import json
import unittest
from pathlib import Path

from backend.app.models import Dataset, Observations, EngineState
from backend.app.resolver import assess


ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "synthetic"


class ResolverTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dataset = Dataset.model_validate_json((DATA / "dataset.json").read_text(encoding="utf-8"))
        cls.scenarios = [Observations.model_validate(x["observations"])
                         for x in json.loads((DATA / "scenarios.json").read_text(encoding="utf-8"))]

    def test_moved_stale_and_missing_gps_abstain_or_do_not_contribute(self):
        stale = assess(self.dataset, self.scenarios[1], ())
        gps = [ev for candidate in stale.candidates for ev in candidate.evidence if ev.family == "gps"]
        self.assertTrue(all(ev.support == 0 for ev in gps))
        missing = assess(self.dataset, self.scenarios[2], ())
        self.assertEqual(missing.state, EngineState.INSUFFICIENT)

    def test_divided_carriageway_ambiguity_has_grounded_direction_question(self):
        result = assess(self.dataset, self.scenarios[0], ())
        self.assertEqual(result.state, EngineState.AMBIGUOUS)
        self.assertIsNotNone(result.question)
        self.assertEqual(result.question.field, "direction")
        self.assertGreaterEqual(len(result.question.options), 2)

    def test_direction_clarification_reranks_deterministically(self):
        observations = Observations.model_validate({
            **self.scenarios[0].model_dump(),
            "direction": "eastbound",
        })
        result = assess(self.dataset, observations, ("q-direction",))
        self.assertEqual(result.state, EngineState.PROVISIONAL)
        self.assertEqual(result.candidates[0].edge_id, "ha_east")
        repeated = assess(self.dataset, observations, ("q-direction",))
        self.assertEqual(result.model_dump(), repeated.model_dump())

    def test_ties_and_unknown_answers_are_preserved(self):
        observations = Observations.model_validate({
            **self.scenarios[0].model_dump(),
            "direction": None,
        })
        ambiguous = assess(self.dataset, observations, ())
        east = next(candidate for candidate in ambiguous.candidates if candidate.edge_id == "ha_east")
        west = next(candidate for candidate in ambiguous.candidates if candidate.edge_id == "ha_west")
        self.assertEqual(east.score, west.score)
        self.assertIsNotNone(ambiguous.question)

    def test_known_data_and_contract_markers_are_synthetic(self):
        self.assertTrue(self.dataset.synthetic)
        self.assertEqual(self.dataset.version, "synthetic-resolver-v1")
        self.assertEqual(set(self.dataset.regions), {"harbour_arc", "canal_cross"})


if __name__ == "__main__":
    unittest.main()
