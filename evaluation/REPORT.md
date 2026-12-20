# CrashBearing Synthetic Evaluation Report

> **Disclosure:** Standalone synthetic evaluation created during final release engineering (Member 4's independently authored benchmark was not present in the repository). Not field validation or real-corridor performance.

- Dataset: `eval-synthetic-v1` (isolated from `backend/app/resolver/` and `data/synthetic/`)
- Frozen input hashes:
  - `dataset.json`: `d2262c77246218d3c361e55294487bff17a36639e25e36e8122a00db68614f4f`
  - `cases.json`: `51c121ac6ce721d3e366828f7976b4df14c4ec1f837b4396a7212ca41ff435b3`
  - `truth.json`: `4a0c9c186fe15dcaf917d8b901a3f27c26d657da0b53c8569a8810dfba21497c`
- Total cases: **36** (decidable edge: **23**, must abstain initially: **24**, clarification eval: **9**)

## CrashBearing vs Naive GPS/Landmark Baseline (Initial Observations)

Baseline rule: pick nearest supplied GPS edge (ignoring staleness/`at_scene`), else first exact landmark match (ignoring direction/conflicts), else abstain.

| Metric | CrashBearing | Baseline (GPS/Landmark) | Denominator |
|---|---:|---:|---|
| Correct provisional suggestions | 12 | 6 | 13 CB / 30 BL suggestions |
| Incorrect provisional suggestions | 1 | 24 | 13 CB / 30 BL suggestions |
| Unsafe suggestions (when must abstain) | 1 | 19 | 24 must-abstain cases |
| Precision (correct / suggestions) | 92.3% | 20.0% | suggested cases |
| Coverage (suggestions / total) | 36.1% | 83.3% | 36 total cases |
| Abstention rate | 63.9% (23/36) | 16.7% (6/36) | 36 total cases |
| Safe abstention rate | 95.8% (23/24) | 20.8% (5/24) | 24 must-abstain cases |
| Top-1 accuracy (decidable) | 91.3% (21/23) | 43.5% (10/23) | 23 decidable cases |
| Top-3 accuracy (decidable) | 100.0% (23/23) | 91.3% (21/23) | 23 decidable cases |

## Post-Clarification Performance

- Clarification scenarios evaluated: **9**
- Grounded questions emitted: **8 / 9**
- Expected post-clarification state matches: **9 / 9**
- Correct post-clarification suggestions: **7**
- Incorrect post-clarification suggestions: **0**
- Safe post-clarification abstentions: **2**

## Latency (`assess` + `check_engine`, warmup excluded)

- Samples: **720** (20 passes × 36 cases)
- Median: **12.935 ms**
- p95: **15.565 ms**
- Max: **18.303 ms**

## Breakdown by Category

| Category | Total | CB Correct | CB Wrong | CB Abstain | BL Correct | BL Wrong | BL Abstain |
|---|---:|---:|---:|---:|---:|---:|---:|
| `alias_multilingual` | 5 | 5 | 0 | 0 | 2 | 2 | 1 |
| `ambiguous` | 6 | 0 | 1 | 5 | 0 | 5 | 1 |
| `clear` | 4 | 4 | 0 | 0 | 3 | 1 | 0 |
| `conflict` | 6 | 0 | 0 | 6 | 0 | 5 | 1 |
| `direction_access` | 5 | 1 | 0 | 4 | 1 | 4 | 0 |
| `gps` | 5 | 2 | 0 | 3 | 0 | 5 | 0 |
| `missing` | 5 | 0 | 0 | 5 | 0 | 2 | 3 |

## Notable Non-Suggestion / Miss Cases (CrashBearing)

- `E-09` (`ambiguous`): state=`PROVISIONAL`, top1=`ml_south`, expected=`ml_south`, outcome=`unsafe_suggestion`

## Limitations

- Synthetic fictional road corridors only; does not represent real Chennai/Indian road topology, GNSS multipath, or live call-taker transcripts.
- Created during final release engineering because Member 4's independent evaluation branch was unavailable.
- Resolver thresholds were **not** tuned against `evaluation/truth.json`.
