# CrashBearing — 2–3 Minute Demo Narration Script

**Simulation only — all corridors and scenarios are synthetic.**

- **[0:00–0:25] Hook & Problem:**
  > *"When a caller reports a crash on a divided highway, phone GPS alone can send responders to the wrong carriageway or across a median. CrashBearing helps call-takers resolve the crash location—not just the caller—without ever auto-confirming."*
  Point to the persistent **Simulation — Not for live dispatch** banner and the offline metric map (zero external map tiles).

- **[0:25–1:00] Ambiguity, Evidence & Tie Preservation:**
  Select **`synthetic-ha-ambiguity`** and click **Resolve location**.
  > *"Both carriageways—Harbour Arc East and West—tie at score 6. Notice there are no fake confidence percentages. The evidence panel explicitly shows road/region +3, landmark +3, and what clues are still missing, while the map tags both segments rank 1."*

- **[1:00–1:35] Grounded Clarification & Re-ranking:**
  Click **East bound** in the single clarifying question.
  > *"CrashBearing asks at most one grounded question. Answering East bound deterministically re-ranks to Provisional at revision 2, with Harbour Arc East leading—yet Confirm stays disabled until a human explicitly selects a segment and enters a reason."*

- **[1:35–2:10] Human Confirmation & Immutable Audit Export:**
  Select **`ha_east`**, enter *"Caller confirmed eastbound carriageway near Harbour Amber Lamp"*, and click **Confirm selected segment**. Click **View audit record** and **Export audit JSON**.
  > *"Every transition—resolve, clarify, confirm—is stored in a revision-checked SQLite audit log and exports cleanly as JSON. Per-session isolation keeps public demo users from seeing or editing each other's cases."*

- **[2:10–2:50] Safety Guards & Evaluation Highlights:**
  Change Travel direction to **Westbound** and click **Add as new evidence** to reopen review (preserving the prior decision in audit). Briefly load:
  - **`synthetic-cc-stale-gps`**: stale GPS contributes `0` with explicit warning.
  - **`synthetic-missing`**: clean `INSUFFICIENT` abstention with zero suggestions.
  - **`synthetic-ha-conflict`**: flags `CONFLICT` instead of guessing.
  > *"On our frozen 36-case synthetic evaluation, CrashBearing reached 92.3% precision and 95.8% safe abstention versus 20.0% precision and 20.8% safe abstention for a naive GPS/landmark baseline, with 12.9 ms median latency."*
