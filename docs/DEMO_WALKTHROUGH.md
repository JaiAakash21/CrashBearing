# CrashBearing — 2–3 Minute Demo Walkthrough

**Simulation only — all corridors and scenarios are synthetic.**

1. **Problem framing (0:00–0:25)**
   - Point out the persistent simulation banner and explain the Track 3 problem: callers on divided carriageways often report stale or displaced handset GPS. CrashBearing separates caller handset location from candidate road segments and refuses to auto-confirm.
2. **Ambiguity & candidate comparison (0:25–1:05)**
   - Select **`synthetic-ha-ambiguity: Harbour ambiguous divided carriageways`** and click **Resolve location**.
   - Highlight on the offline metric map that `ha_east` (1) and `ha_west` (1) are drawn separately with no external map tiles and zero confidence percentages.
   - Show the **Evidence** table (`road_region` +3, `landmark` +3, missing families explicitly listed) and the **Tied with** badge.
3. **Clarification & re-ranking (1:05–1:40)**
   - Click **East bound** in the single grounded clarifying question.
   - Show the state transition from `AMBIGUOUS` (revision 1) to `PROVISIONAL` (revision 2) with `ha_east` leading. Note that **Confirm selected segment** remains disabled until a segment is explicitly selected and a reason is entered.
4. **Human confirmation & audit export (1:40–2:15)**
   - Select `ha_east`, enter a reason (e.g., *"Caller confirmed eastbound carriageway near Harbour Amber Lamp"*), and click **Confirm selected segment**.
   - Click **View audit record** to show the immutable `resolve -> clarify -> confirm` sequence, then **Export audit JSON** to download the full record.
5. **Reopening, abstention & safety guards (2:15–2:50)**
   - Change **Travel direction** to **Westbound** and click **Add as new evidence** to show review reopening while preserving the prior decision in audit history.
   - Switch to **`synthetic-cc-stale-gps`** to show the stale GPS warning (GPS contributes `0`), **`synthetic-missing`** to show clean abstention (`INSUFFICIENT`), and **`synthetic-ha-conflict`** to show `CONFLICT`.
