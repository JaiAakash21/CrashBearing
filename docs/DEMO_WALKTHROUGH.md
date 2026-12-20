# CrashBearing — 2–3 Minute Judge Demo Narration

**Demo Mode · Synthetic data only — not for live dispatch.**

- **[0:00–0:25] Problem & Safety Framing**
  > *"When a crash happens on a divided highway, handset GPS alone can send responders to the wrong carriageway. CrashBearing helps call-takers locate the crash—not just the caller—offline, deterministically, and without ever auto-confirming."*
  Point to the compact **Demo Mode · Not for live dispatch** badge and open **Info** briefly to note synthetic dataset version, evidence weights, and the honest session-isolation / SQLite disclosures.

- **[0:25–0:55] Optional Intelligent Intake (No Paid AI APIs)**
  Paste: *"Near Amber Lamp on HA-101, heading east. The caller has moved away from the incident."*
  > *"Operators can paste raw English or Tamil report text. Deterministic dataset-alias parsing extracts clues into review chips—marking derived regions as inferred—and never treats inferred text as confirmed evidence or fabricates GPS."*

- **[0:55–1:35] Guided Demo — Step 1: Tied Carriageways & Map Honesty**
  Click **Demo → 1. Ambiguous carriageways** (or click the **Tie** card).
  > *"Both carriageways show amber `=` badges—never pretending one tied road uniquely leads. There are zero fake confidence percentages. The offline metric map draws realistic carriageways, median divider, arrows, landmarks, and route shield HA-101 with zero external map tiles."*

- **[1:35–2:10] Clarification, Before/After & Human Audit**
  Click **East bound** in the highlighted clarifying question.
  > *"Show the Before/After delta card and toggle Before vs After right on the map. Confirm stays disabled until a human explicitly selects a segment and writes a reason."*
  Select **Harbour Arc East**, enter a reason, click **Confirm selected segment**, then click **View audit record** and **Export audit JSON**.

- **[2:10–2:55] Safety Guards & Transparent Evaluation**
  Step quickly through **Demo → 2. Stale GPS guard** (blue handset pin separated, GPS contributes 0), **3. Insufficient evidence** (clean abstention), and **4. Conflicting report** (red conflict state). Open **Evaluation** in the header.
  > *"On our frozen 36-case synthetic suite, CrashBearing reached 92.3% precision and 95.8% safe abstention versus 20.0% and 20.8% for a naive GPS/landmark baseline. We openly disclose that this suite is synthetic, not independently validated by Member 4, and still flags 1/24 unsafe-suggestion failure (`E-09`)."*
