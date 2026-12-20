"""API lifecycle tests use a deliberately injected test double, never benchmark truth."""
import concurrent.futures
import copy
import json
import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient

from backend.app.engine import unavailable_resolver
from backend.app.main import create_app, ROOT
from backend.app.models import Candidate, EngineResult, Evidence, Question, QuestionOption
from scripts.integration_smoke import run as run_integration_smoke

EXAMPLES = ROOT / "contracts/examples"
OBS = json.loads((EXAMPLES / "scenarios.json").read_text())[0]["observations"]

def fake_engine(dataset, observations, answered_question_ids):
    candidates = []
    for edge in dataset.edges:
        evidence = [Evidence(family="landmark", weight=3, support=1, explanation="Test fixture match")]
        if observations.road_ref:
            evidence.append(Evidence(family="road_region", weight=3,
                support=1 if observations.road_ref == edge.road_ref else -1,
                explanation="Test fixture road comparison"))
        candidates.append(Candidate(edge_id=edge.id, score=sum(e.weight*e.support for e in evidence), evidence=evidence))
    state = "PROVISIONAL" if observations.road_ref in {"Demo Main","Demo Service"} else "AMBIGUOUS"
    question = None
    if state == "AMBIGUOUS" and "q-road" not in answered_question_ids:
        question = Question(id="q-road",field="road_ref",prompt="Which fictional road?",
            options=[QuestionOption(id="main",label="Main",value="Demo Main"),
                     QuestionOption(id="service",label="Service",value="Demo Service")])
    return EngineResult(state=state,candidates=candidates,question=question)

class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db = Path(self.temp.name)/"test.sqlite3"
        self.client = TestClient(create_app(data_dir=EXAMPLES, db_path=self.db, resolver=fake_engine))

    def tearDown(self):
        self.client.close()
        self.temp.cleanup()

    def resolve(self, **changes):
        r = self.client.post("/resolve",json={"observations":{**OBS,**changes}})
        self.assertEqual(r.status_code,200,r.text)
        return r.json()

    def clarify(self,a,answer="main"):
        return self.client.post("/clarify",json={"run_id":a["run_id"],"revision":a["revision"],"question_id":"q-road","answer":answer})

    def confirm(self,a,**changes):
        return self.client.post("/confirm",json={"run_id":a["run_id"],"revision":a["revision"],"mode":"confirm","edge_id":"e1","reason":"Synthetic operator observed reported road",**changes})

    def test_health_dataset_scenarios(self):
        self.assertEqual(self.client.get("/health").status_code,200)
        self.assertEqual(self.client.get("/dataset").json()["version"],"contract-smoke-v1")
        self.assertEqual(self.client.get("/scenarios").json()[0]["observations"],OBS)

    def test_integration_smoke_harness_with_contract_fixture(self):
        run_integration_smoke(data_dir=EXAMPLES, resolver=fake_engine)

    def test_utf8_dataset_aliases_load_without_locale_dependency(self):
        data_dir = Path(self.temp.name) / "unicode-data"
        data_dir.mkdir()
        dataset = json.loads((EXAMPLES / "dataset.json").read_text(encoding="utf-8"))
        dataset["landmarks"][0]["aliases"].append("கதவு")
        (data_dir / "dataset.json").write_text(json.dumps(dataset, ensure_ascii=False), encoding="utf-8")
        (data_dir / "scenarios.json").write_bytes((EXAMPLES / "scenarios.json").read_bytes())
        c = TestClient(create_app(data_dir=data_dir, db_path=self.db, resolver=fake_engine))
        self.assertEqual(c.get("/dataset").json()["landmarks"][0]["aliases"][-1], "கதவு")
        c.close()

    def test_lifecycle_and_audit(self):
        a=self.resolve()
        self.assertEqual(a["state"],"AMBIGUOUS")
        self.assertIsNone(a["decision"])
        self.assertEqual([x["edge_id"] for x in a["engine"]["candidates"]],["e1","e2"])
        b=self.clarify(a)
        self.assertEqual(b.status_code,200,b.text)
        b=b.json()
        self.assertEqual(b["state"],"PROVISIONAL")
        self.assertEqual(b["revision"],2)
        self.assertIsNone(b["decision"])
        c=self.confirm(b)
        self.assertEqual(c.status_code,200,c.text)
        self.assertEqual(c.json()["state"],"OPERATOR_CONFIRMED")
        audit=self.client.get("/audit/"+a["run_id"]).json()
        self.assertEqual([x["action"] for x in audit["events"]],["resolve","clarify","confirm"])
        self.assertEqual([x["assessment"]["revision"] for x in audit["events"]],[1,2,3])
        self.assertEqual(audit["events"][1]["clarification"]["answer"],"main")

    def test_duplicate_and_stale(self):
        a=self.resolve()
        self.assertEqual(self.clarify(a).status_code,200)
        self.assertEqual(self.clarify(a).status_code,409)
        self.assertEqual(self.confirm(a).status_code,409)

    def test_unknown_answer_preserves_uncertainty(self):
        a=self.resolve()
        b=self.clarify(a,"unknown").json()
        self.assertEqual(b["state"],"AMBIGUOUS")
        self.assertEqual(b["observations"],a["observations"])
        self.assertIsNone(b["engine"]["question"])

    def test_invalid_answer_and_question(self):
        a=self.resolve()
        self.assertEqual(self.clarify(a,"bogus").status_code,422)
        self.assertEqual(self.client.post("/clarify",json={"run_id":a["run_id"],"revision":1,"question_id":"wrong","answer":"main"}).status_code,409)

    def test_confirmation_checks(self):
        a=self.resolve()
        for changes in ({"reason":"   "},{"edge_id":"invalid"},{"edge_id":None}):
            self.assertEqual(self.confirm(a,**changes).status_code,422)
        c=self.confirm(a)
        self.assertEqual(c.status_code,200)
        self.assertEqual(self.confirm(c.json()).status_code,409)

    def test_override_is_not_confirmation(self):
        a=self.resolve()
        r=self.confirm(a,mode="override",edge_id=None)
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json()["state"],"OPERATOR_OVERRIDE")
        self.assertEqual(r.json()["decision"]["mode"],"override")

    def test_new_evidence_reopens(self):
        a=self.resolve(road_ref="Demo Main")
        b=self.confirm(a).json()
        c=self.client.post("/resolve",json={"run_id":b["run_id"],"revision":b["revision"],
            "observations":{**OBS,"road_ref":"Demo Service"}})
        self.assertEqual(c.status_code,200,c.text)
        self.assertEqual(c.json()["state"],"PROVISIONAL")
        self.assertEqual(c.json()["engine"]["candidates"][0]["edge_id"],"e2")
        self.assertIsNone(c.json()["decision"])
        events=self.client.get("/audit/"+a["run_id"]).json()["events"]
        self.assertEqual(events[1]["assessment"]["state"],"OPERATOR_CONFIRMED")
        self.assertEqual(events[2]["action"],"new_evidence")

    def test_invalid_observations(self):
        for changes in ({"synthetic":False},{"region":"wrong"},{"direction":"diagonal"},{"unknown":"no"},
                        {"caller":{"position":{"x":1e12,"y":0}}},{"scenario_clock":"2026-12-19T08:00:00"}):
            r=self.client.post("/resolve",json={"observations":{**OBS,**changes}})
            self.assertEqual(r.status_code,422,r.text)
        r=self.client.post("/resolve",json={"observations":{**OBS,"dataset_version":"wrong"}})
        self.assertEqual(r.status_code,409)
        r=self.client.post("/resolve",json={"observations":{**OBS,"caller":{"observed_at":"2026-12-19T09:00:00Z"}}})
        self.assertEqual(r.status_code,422)
        r=self.client.post("/resolve",content=json.dumps({"observations":{**OBS,"caller":{"position":{"x":float("nan"),"y":0}}}}),headers={"Content-Type":"application/json"})
        self.assertEqual(r.status_code,422)

    def test_missing_and_invalid_dataset(self):
        c=TestClient(create_app(data_dir=Path(self.temp.name)/"missing",db_path=self.db,resolver=fake_engine))
        self.assertEqual(c.get("/health").status_code,503)
        self.assertEqual(c.get("/dataset").status_code,503)
        self.assertEqual(c.post("/resolve",json={"observations":OBS}).status_code,503)
        self.assertEqual(self.client.get("/audit/unknown").status_code,404)
        c.close()

    def test_fallback_abstains(self):
        c=TestClient(create_app(data_dir=EXAMPLES,db_path=self.db,resolver=unavailable_resolver))
        self.assertEqual(c.get("/health").status_code,503)
        r=c.post("/resolve",json={"observations":OBS})
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.json()["state"],"INSUFFICIENT")
        self.assertEqual(r.json()["engine"]["candidates"],[])
        c.close()

    def test_persists_across_app_restart(self):
        a=self.resolve()
        c=TestClient(create_app(data_dir=EXAMPLES,db_path=self.db,resolver=fake_engine))
        self.assertEqual(c.get("/audit/"+a["run_id"]).json()["events"][0]["assessment"],a)
        c.close()

    def test_parallel_duplicate_only_one_commit(self):
        a=self.resolve()
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
            codes=list(ex.map(lambda _:self.clarify(a).status_code,range(2)))
        self.assertEqual(sorted(codes),[200,409])
        self.assertEqual(len(self.client.get("/audit/"+a["run_id"]).json()["events"]),2)

    def test_bad_resolver_fails_closed(self):
        def bad(dataset,obs,asked):
            return EngineResult(state="PROVISIONAL",candidates=[])
        c=TestClient(create_app(data_dir=EXAMPLES,db_path=self.db,resolver=bad))
        self.assertEqual(c.post("/resolve",json={"observations":OBS}).status_code,503)
        c.close()

    def test_gps_guard(self):
        def bad_gps(dataset,obs,asked):
            return EngineResult(state="AMBIGUOUS",candidates=[Candidate(edge_id="e1",score=1,evidence=[Evidence(family="gps",weight=1,support=1,explanation="bad")])])
        c=TestClient(create_app(data_dir=EXAMPLES,db_path=self.db,resolver=bad_gps))
        for caller in ({"at_scene":"no"},{"at_scene":"yes","position":{"x":0,"y":0},"radius_m":10,"observed_at":"2026-12-19T07:50:00Z"}):
            self.assertEqual(c.post("/resolve",json={"observations":{**OBS,"caller":caller}}).status_code,503)
        c.close()

    def test_positive_evidence_requires_a_supplied_clue(self):
        for family, observations in (
            ("landmark", {**OBS, "landmark": None}),
            ("relation", OBS),
            ("direction", OBS),
        ):
            with self.subTest(family=family):
                def unsupported(dataset, obs, asked):
                    weight = {"landmark": 3, "relation": 2, "direction": 2}[family]
                    evidence = Evidence(family=family, weight=weight, support=1,
                                        explanation="Unsupported test contribution")
                    return EngineResult(state="AMBIGUOUS", candidates=[
                        Candidate(edge_id="e1", score=weight, evidence=[evidence])])
                c = TestClient(create_app(data_dir=EXAMPLES, db_path=self.db, resolver=unsupported))
                self.assertEqual(c.post("/resolve", json={"observations": observations}).status_code, 503)
                c.close()

    def test_session_isolation_prevents_cross_user_access(self):
        a = self.client.post("/resolve", json={"observations": OBS}, headers={"X-Session-Id": "session-alpha-123"})
        self.assertEqual(a.status_code, 200)
        run_id = a.json()["run_id"]
        self.assertEqual(self.client.get(f"/audit/{run_id}", headers={"X-Session-Id": "session-alpha-123"}).status_code, 200)
        self.assertEqual(self.client.get(f"/audit/{run_id}", headers={"X-Session-Id": "session-beta-456"}).status_code, 404)
        self.assertEqual(self.client.get(f"/audit/{run_id}").status_code, 404)
        self.assertEqual(self.client.post("/clarify", json={
            "run_id": run_id, "revision": 1, "question_id": "q-road", "answer": "main"
        }, headers={"X-Session-Id": "session-beta-456"}).status_code, 404)

    def test_payload_size_limit_and_security_headers(self):
        r = self.client.post("/resolve", content="x" * 70_000, headers={"Content-Type": "application/json"})
        self.assertEqual(r.status_code, 413)
        h = self.client.get("/health")
        self.assertEqual(h.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(h.headers.get("x-frame-options"), "DENY")

if __name__ == "__main__":
    unittest.main()
