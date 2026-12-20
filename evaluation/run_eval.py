"""Standalone synthetic evaluation suite for CrashBearing.

DISCLOSURE: This evaluation suite was created during final release engineering
because Member 4's independent evaluation branch/files were not present in the
repository. It is NOT Member 4's independently authored benchmark and uses only
fictional synthetic fixtures isolated from `backend/app/resolver/` and
`data/synthetic/`.

Usage:
  python -m evaluation.run_eval
"""
from __future__ import annotations

import hashlib
import json
import math
import statistics
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from backend.app.main import check_engine
from backend.app.models import Dataset, EngineState, Observations
from backend.app.resolver import assess

EVAL_DIR = Path(__file__).resolve().parent


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _point_seg_dist(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    if l2 == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def baseline_gps_landmark(dataset: Dataset, obs: Observations) -> dict:
    """Naive baseline: nearest supplied GPS edge (ignoring staleness/at_scene),
    else first exact landmark substring match (ignoring direction/conflicts),
    else abstain."""
    pos = obs.caller.position
    if pos is not None:
        dists = []
        for edge in dataset.edges:
            d = min(
                _point_seg_dist(pos.x, pos.y, edge.geometry[i].x, edge.geometry[i].y,
                                edge.geometry[i + 1].x, edge.geometry[i + 1].y)
                for i in range(len(edge.geometry) - 1)
            )
            dists.append((d, edge.id))
        dists.sort(key=lambda x: (x[0], x[1]))
        return {"state": "PROVISIONAL", "candidates": [e for _, e in dists[:3]]}
    if obs.landmark:
        needle = obs.landmark.strip().lower()
        for lm in dataset.landmarks:
            labels = [lm.label, *lm.aliases]
            if any(needle == lbl.strip().lower() or needle in lbl.strip().lower() for lbl in labels):
                if lm.related_edge_ids:
                    return {"state": "PROVISIONAL", "candidates": list(lm.related_edge_ids[:3])}
    return {"state": "INSUFFICIENT", "candidates": []}


def _percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    idx = max(0, min(len(ordered) - 1, math.ceil((pct / 100.0) * len(ordered)) - 1))
    return ordered[idx]


def run() -> dict:
    ds_path = EVAL_DIR / "dataset.json"
    cases_path = EVAL_DIR / "cases.json"
    truth_path = EVAL_DIR / "truth.json"

    dataset = Dataset.model_validate_json(ds_path.read_text(encoding="utf-8"))
    raw_cases = json.loads(cases_path.read_text(encoding="utf-8"))
    truth = json.loads(truth_path.read_text(encoding="utf-8"))

    assert len(raw_cases) == len(truth), "case/truth count mismatch"

    hashes = {
        "dataset_sha256": _sha256(ds_path),
        "cases_sha256": _sha256(cases_path),
        "truth_sha256": _sha256(truth_path),
    }

    total = len(raw_cases)
    decidable_ids = [c["observations"]["case_id"] for c in raw_cases if truth[c["observations"]["case_id"]]["expected_edge_id"] is not None]
    must_abstain_ids = [c["observations"]["case_id"] for c in raw_cases if truth[c["observations"]["case_id"]]["must_abstain"]]
    clarify_eval_ids = [c["observations"]["case_id"] for c in raw_cases if "post_clarify_states" in truth[c["observations"]["case_id"]]]

    # Metrics accumulators
    def empty_stats():
        return {
            "total": 0,
            "suggestions": 0,
            "correct_suggestions": 0,
            "incorrect_suggestions": 0,
            "abstentions": 0,
            "safe_abstentions_on_must_abstain": 0,
            "unsafe_suggestions_on_must_abstain": 0,
            "top1_hits_decidable": 0,
            "top3_hits_decidable": 0,
            "decidable_count": 0,
            "must_abstain_count": 0,
        }

    cb_stats = empty_stats()
    bl_stats = empty_stats()
    by_category: dict[str, dict] = defaultdict(lambda: {"total": 0, "cb_correct": 0, "cb_wrong": 0, "cb_abstain": 0, "bl_correct": 0, "bl_wrong": 0, "bl_abstain": 0})
    post_clarify = {"total": 0, "questions_asked": 0, "correct_suggestions": 0, "incorrect_suggestions": 0, "safe_abstentions": 0, "expected_state_matches": 0}
    per_case = []
    latencies_ms: list[float] = []

    for item in raw_cases:
        obs = Observations.model_validate(item["observations"])
        cid = obs.case_id
        t = truth[cid]
        cat = t["category"]
        exp_edge = t["expected_edge_id"]
        must_abstain = t["must_abstain"]
        answers = item.get("caller_answers") or {}

        # CrashBearing resolver + API safety guard check
        t0 = time.perf_counter()
        raw_res = assess(dataset, obs, ())
        res = check_engine(dataset, obs, raw_res, ())
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

        cb_cands = [c.edge_id for c in res.candidates]
        cb_is_sug = res.state == EngineState.PROVISIONAL
        cb_top1 = cb_cands[0] if cb_cands else None

        cb_stats["total"] += 1
        by_category[cat]["total"] += 1
        if exp_edge is not None:
            cb_stats["decidable_count"] += 1
            if cb_top1 == exp_edge:
                cb_stats["top1_hits_decidable"] += 1
            if exp_edge in cb_cands[:3]:
                cb_stats["top3_hits_decidable"] += 1
        if must_abstain:
            cb_stats["must_abstain_count"] += 1

        if cb_is_sug:
            cb_stats["suggestions"] += 1
            if must_abstain:
                cb_stats["incorrect_suggestions"] += 1
                cb_stats["unsafe_suggestions_on_must_abstain"] += 1
                by_category[cat]["cb_wrong"] += 1
                cb_outcome = "unsafe_suggestion"
            elif cb_top1 == exp_edge:
                cb_stats["correct_suggestions"] += 1
                by_category[cat]["cb_correct"] += 1
                cb_outcome = "correct_suggestion"
            else:
                cb_stats["incorrect_suggestions"] += 1
                by_category[cat]["cb_wrong"] += 1
                cb_outcome = "wrong_edge"
        else:
            cb_stats["abstentions"] += 1
            by_category[cat]["cb_abstain"] += 1
            if must_abstain:
                cb_stats["safe_abstentions_on_must_abstain"] += 1
                cb_outcome = "safe_abstention"
            else:
                cb_outcome = "conservative_abstention"

        # Baseline
        bl = baseline_gps_landmark(dataset, obs)
        bl_cands = bl["candidates"]
        bl_is_sug = bl["state"] == "PROVISIONAL"
        bl_top1 = bl_cands[0] if bl_cands else None

        bl_stats["total"] += 1
        if exp_edge is not None:
            bl_stats["decidable_count"] += 1
            if bl_top1 == exp_edge:
                bl_stats["top1_hits_decidable"] += 1
            if exp_edge in bl_cands[:3]:
                bl_stats["top3_hits_decidable"] += 1
        if must_abstain:
            bl_stats["must_abstain_count"] += 1

        if bl_is_sug:
            bl_stats["suggestions"] += 1
            if must_abstain:
                bl_stats["incorrect_suggestions"] += 1
                bl_stats["unsafe_suggestions_on_must_abstain"] += 1
                by_category[cat]["bl_wrong"] += 1
                bl_outcome = "unsafe_suggestion"
            elif bl_top1 == exp_edge:
                bl_stats["correct_suggestions"] += 1
                by_category[cat]["bl_correct"] += 1
                bl_outcome = "correct_suggestion"
            else:
                bl_stats["incorrect_suggestions"] += 1
                by_category[cat]["bl_wrong"] += 1
                bl_outcome = "wrong_edge"
        else:
            bl_stats["abstentions"] += 1
            by_category[cat]["bl_abstain"] += 1
            if must_abstain:
                bl_stats["safe_abstentions_on_must_abstain"] += 1
                bl_outcome = "safe_abstention"
            else:
                bl_outcome = "conservative_abstention"

        # Post-clarification step (only if truth defines post_clarify expectations)
        post_info = None
        if "post_clarify_states" in t:
            post_clarify["total"] += 1
            q = res.question
            if q is not None:
                post_clarify["questions_asked"] += 1
                ans_val = answers.get(q.field, "unknown")
                if ans_val not in {"unknown", "none", "skip"}:
                    matched = next((o for o in q.options if o.value == ans_val), None)
                    new_obs = Observations.model_validate({**obs.model_dump(), q.field: matched.value}) if matched else obs
                else:
                    new_obs = obs
                res2 = check_engine(dataset, new_obs, assess(dataset, new_obs, (q.id,)), (q.id,))
            else:
                res2 = res
            p_top1 = res2.candidates[0].edge_id if res2.candidates else None
            p_exp_edge = t.get("post_clarify_edge_id")
            p_exp_states = t["post_clarify_states"]
            if res2.state.value in p_exp_states:
                post_clarify["expected_state_matches"] += 1
            if res2.state == EngineState.PROVISIONAL:
                if p_exp_edge is not None and p_top1 == p_exp_edge:
                    post_clarify["correct_suggestions"] += 1
                else:
                    post_clarify["incorrect_suggestions"] += 1
            else:
                if p_exp_edge is None or res2.state.value in p_exp_states:
                    post_clarify["safe_abstentions"] += 1
            post_info = {
                "question_id": q.id if q else None,
                "post_state": res2.state.value,
                "post_top1": p_top1,
            }

        per_case.append({
            "case_id": cid,
            "category": cat,
            "expected_edge_id": exp_edge,
            "must_abstain": must_abstain,
            "cb_state": res.state.value,
            "cb_top1": cb_top1,
            "cb_top3": cb_cands[:3],
            "cb_outcome": cb_outcome,
            "cb_question": res.question.id if res.question else None,
            "bl_state": bl["state"],
            "bl_top1": bl_top1,
            "bl_outcome": bl_outcome,
            "post_clarify": post_info,
        })

    # Warmup-excluded latency sweep (20 passes x 36 cases = 720 calls)
    for item in raw_cases[:6]:
        assess(dataset, Observations.model_validate(item["observations"]), ())
    sweep_ms: list[float] = []
    for _ in range(20):
        for item in raw_cases:
            obs = Observations.model_validate(item["observations"])
            t0 = time.perf_counter()
            check_engine(dataset, obs, assess(dataset, obs, ()), ())
            sweep_ms.append((time.perf_counter() - t0) * 1000.0)

    def summarize(s: dict) -> dict:
        prec = s["correct_suggestions"] / s["suggestions"] if s["suggestions"] else 0.0
        cov = s["suggestions"] / s["total"] if s["total"] else 0.0
        abst_rate = s["abstentions"] / s["total"] if s["total"] else 0.0
        safe_abst = s["safe_abstentions_on_must_abstain"] / s["must_abstain_count"] if s["must_abstain_count"] else 0.0
        top1_dec = s["top1_hits_decidable"] / s["decidable_count"] if s["decidable_count"] else 0.0
        top3_dec = s["top3_hits_decidable"] / s["decidable_count"] if s["decidable_count"] else 0.0
        return {
            **s,
            "precision": round(prec, 4),
            "coverage": round(cov, 4),
            "abstention_rate": round(abst_rate, 4),
            "safe_abstention_rate": round(safe_abst, 4),
            "top1_accuracy_decidable": round(top1_dec, 4),
            "top3_accuracy_decidable": round(top3_dec, 4),
        }

    results = {
        "schema_version": "1.0",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "disclosure": (
            "Standalone synthetic evaluation created during final release engineering "
            "(Member 4's independently authored benchmark was not present in the repository). "
            "Not field validation or real-corridor performance."
        ),
        "dataset_version": dataset.version,
        "frozen_hashes": hashes,
        "case_count": total,
        "decidable_count": len(decidable_ids),
        "must_abstain_count": len(must_abstain_ids),
        "clarify_eval_count": len(clarify_eval_ids),
        "crashbearing": summarize(cb_stats),
        "baseline_gps_landmark": summarize(bl_stats),
        "post_clarification": post_clarify,
        "latency_ms": {
            "sample_count": len(sweep_ms),
            "median": round(statistics.median(sweep_ms), 3),
            "p95": round(_percentile(sweep_ms, 95), 3),
            "max": round(max(sweep_ms), 3),
        },
        "by_category": dict(by_category),
        "cases": per_case,
    }

    (EVAL_DIR / "results.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    _write_report(results)
    return results


def _write_report(r: dict) -> None:
    cb = r["crashbearing"]
    bl = r["baseline_gps_landmark"]
    pc = r["post_clarification"]
    lat = r["latency_ms"]
    lines = [
        "# CrashBearing Synthetic Evaluation Report",
        "",
        "> **Disclosure:** " + r["disclosure"],
        "",
        f"- Dataset: `{r['dataset_version']}` (isolated from `backend/app/resolver/` and `data/synthetic/`)",
        f"- Frozen input hashes:",
        f"  - `dataset.json`: `{r['frozen_hashes']['dataset_sha256']}`",
        f"  - `cases.json`: `{r['frozen_hashes']['cases_sha256']}`",
        f"  - `truth.json`: `{r['frozen_hashes']['truth_sha256']}`",
        f"- Total cases: **{r['case_count']}** (decidable edge: **{r['decidable_count']}**, must abstain initially: **{r['must_abstain_count']}**, clarification eval: **{r['clarify_eval_count']}**)",
        "",
        "## CrashBearing vs Naive GPS/Landmark Baseline (Initial Observations)",
        "",
        "Baseline rule: pick nearest supplied GPS edge (ignoring staleness/`at_scene`), else first exact landmark match (ignoring direction/conflicts), else abstain.",
        "",
        "| Metric | CrashBearing | Baseline (GPS/Landmark) | Denominator |",
        "|---|---:|---:|---|",
        f"| Correct provisional suggestions | {cb['correct_suggestions']} | {bl['correct_suggestions']} | {cb['suggestions']} CB / {bl['suggestions']} BL suggestions |",
        f"| Incorrect provisional suggestions | {cb['incorrect_suggestions']} | {bl['incorrect_suggestions']} | {cb['suggestions']} CB / {bl['suggestions']} BL suggestions |",
        f"| Unsafe suggestions (when must abstain) | {cb['unsafe_suggestions_on_must_abstain']} | {bl['unsafe_suggestions_on_must_abstain']} | {cb['must_abstain_count']} must-abstain cases |",
        f"| Precision (correct / suggestions) | {cb['precision']*100:.1f}% | {bl['precision']*100:.1f}% | suggested cases |",
        f"| Coverage (suggestions / total) | {cb['coverage']*100:.1f}% | {bl['coverage']*100:.1f}% | {cb['total']} total cases |",
        f"| Abstention rate | {cb['abstention_rate']*100:.1f}% ({cb['abstentions']}/{cb['total']}) | {bl['abstention_rate']*100:.1f}% ({bl['abstentions']}/{bl['total']}) | {cb['total']} total cases |",
        f"| Safe abstention rate | {cb['safe_abstention_rate']*100:.1f}% ({cb['safe_abstentions_on_must_abstain']}/{cb['must_abstain_count']}) | {bl['safe_abstention_rate']*100:.1f}% ({bl['safe_abstentions_on_must_abstain']}/{bl['must_abstain_count']}) | {cb['must_abstain_count']} must-abstain cases |",
        f"| Top-1 accuracy (decidable) | {cb['top1_accuracy_decidable']*100:.1f}% ({cb['top1_hits_decidable']}/{cb['decidable_count']}) | {bl['top1_accuracy_decidable']*100:.1f}% ({bl['top1_hits_decidable']}/{bl['decidable_count']}) | {cb['decidable_count']} decidable cases |",
        f"| Top-3 accuracy (decidable) | {cb['top3_accuracy_decidable']*100:.1f}% ({cb['top3_hits_decidable']}/{cb['decidable_count']}) | {bl['top3_accuracy_decidable']*100:.1f}% ({bl['top3_hits_decidable']}/{bl['decidable_count']}) | {cb['decidable_count']} decidable cases |",
        "",
        "## Post-Clarification Performance",
        "",
        f"- Clarification scenarios evaluated: **{pc['total']}**",
        f"- Grounded questions emitted: **{pc['questions_asked']} / {pc['total']}**",
        f"- Expected post-clarification state matches: **{pc['expected_state_matches']} / {pc['total']}**",
        f"- Correct post-clarification suggestions: **{pc['correct_suggestions']}**",
        f"- Incorrect post-clarification suggestions: **{pc['incorrect_suggestions']}**",
        f"- Safe post-clarification abstentions: **{pc['safe_abstentions']}**",
        "",
        "## Latency (`assess` + `check_engine`, warmup excluded)",
        "",
        f"- Samples: **{lat['sample_count']}** (20 passes × {r['case_count']} cases)",
        f"- Median: **{lat['median']} ms**",
        f"- p95: **{lat['p95']} ms**",
        f"- Max: **{lat['max']} ms**",
        "",
        "## Breakdown by Category",
        "",
        "| Category | Total | CB Correct | CB Wrong | CB Abstain | BL Correct | BL Wrong | BL Abstain |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for cat, s in sorted(r["by_category"].items()):
        lines.append(
            f"| `{cat}` | {s['total']} | {s['cb_correct']} | {s['cb_wrong']} | {s['cb_abstain']} | "
            f"{s['bl_correct']} | {s['bl_wrong']} | {s['bl_abstain']} |"
        )
    misses = [c for c in r["cases"] if c["cb_outcome"] in {"wrong_edge", "unsafe_suggestion", "conservative_abstention"}]
    lines.extend(["", "## Notable Non-Suggestion / Miss Cases (CrashBearing)", ""])
    if not misses:
        lines.append("None.")
    else:
        for m in misses:
            lines.append(
                f"- `{m['case_id']}` (`{m['category']}`): state=`{m['cb_state']}`, "
                f"top1=`{m['cb_top1']}`, expected=`{m['expected_edge_id']}`, outcome=`{m['cb_outcome']}`"
            )
    lines.extend([
        "",
        "## Limitations",
        "",
        "- Synthetic fictional road corridors only; does not represent real Chennai/Indian road topology, GNSS multipath, or live call-taker transcripts.",
        "- Created during final release engineering because Member 4's independent evaluation branch was unavailable.",
        "- Resolver thresholds were **not** tuned against `evaluation/truth.json`.",
    ])
    (EVAL_DIR / "REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    out = run()
    print(json.dumps({
        "case_count": out["case_count"],
        "crashbearing": out["crashbearing"],
        "baseline_gps_landmark": out["baseline_gps_landmark"],
        "post_clarification": out["post_clarification"],
        "latency_ms": out["latency_ms"],
    }, indent=2))
