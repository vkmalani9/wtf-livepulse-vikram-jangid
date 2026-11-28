# Seed Calibration

Purpose: prove, before any seed code exists, that the generated dataset lands inside every reviewer validation band (V1–V10) and every per-gym revenue band (Data Spec §5.3). The seed engine reads these targets as constants from `packages/contracts`; `scripts/validate-seed` asserts them after every cold start.

Related decisions: T-01 … T-06, N-03, N-04, N-05, N-10 in [decision-log.md](../decision-log.md).

---

## 1. Member population (V2, V3)

| Gym | Members | Monthly | Quarterly | Annual | Active % | Active | Inactive | Frozen |
|---|---|---|---|---|---|---|---|---|
| Lajpat Nagar | 650 | 325 | 195 | 130 | 88 % | 572 | 52 | 26 |
| Connaught Place | 550 | 220 | 220 | 110 | 85 % | 468 | 55 | 27 |
| Bandra West | 750 | 300 | 300 | 150 | 90 % | 675 | 50 | 25 |
| Powai | 600 | 240 | 240 | 120 | 87 % | 522 | 52 | 26 |
| Indiranagar | 550 | 220 | 220 | 110 | 89 % | 490 | 40 | 20 |
| Koramangala | 500 | 200 | 200 | 100 | 86 % | 430 | 47 | 23 |
| Banjara Hills | 450 | 225 | 135 | 90 | 84 % | 378 | 48 | 24 |
| Sector 18 Noida | 400 | 240 | 100 | 60 | 82 % | 328 | 48 | 24 |
| Salt Lake | 300 | 180 | 90 | 30 | 80 % | 240 | 40 | 20 |
| Velachery | 250 | 150 | 75 | 25 | 78 % | 195 | 37 | 18 |
| **Total** | **5,000** | 2,300 | 1,775 | 925 | — | **4,298** | **469** | **233** |

- V2 = 5,000 ✓ · V3 = 4,298 ✓ (band 4,100–4,400).
- Status remainder is split 2 : 1 inactive : frozen (N-04). The literal "8 % / 4 %" cannot hold alongside the per-gym active %.
- Rounding remainders go to `inactive` so per-gym totals are exact.

## 2. Member type and join dates (T-04, T-05, N-05)

| Segment | Count | Join date | Payments |
|---|---|---|---|
| New, active | ~3,440 | Last 90 days, skewed older (see §3) | 1 |
| Renewal — quarterly | ~560 | 91–180 days ago | 2: join, join + 90 d (lands 1–90 d ago) |
| Renewal — monthly | ~440 | 31–89 days ago | 2: join, join + 30 d (lands 1–59 d ago) |
| Renewal — annual | 0 | — | Excluded: second payment would be in the future |
| Inactive / frozen (new) | ~560 of the 702 | 91–180 days ago | 1 |

- Total renewals = **1,000** (20 %) from the 4,075 monthly + quarterly members, drawn proportionally per gym.
- `plan_expires_at` = latest payment + plan duration.
- The renewal-specific rule ("two payments") overrides the general rule ("joined in 90 days ⇒ one payment"), per N-05.

## 3. Revenue — last 30 days (V10, cross-gym ranking)

Uniform join dates would put about one third of first-payment revenue in the last 30 days (Bandra ≈ ₹11.5 L vs a ₹5.5 L ceiling). The allowed share is only **8–16 %** of each gym's first-payment revenue. Targets are therefore expressed as **payment counts per plan in the last 30 days**, set to the band midpoint.

| Gym | Monthly | Quarterly | Annual | 30-day revenue | Band | Position |
|---|---|---|---|---|---|---|
| Lajpat Nagar | 78 | 25 | 9 | ₹3,24,888 | ₹2.5 L–₹4.0 L | 50 % |
| Connaught Place | 42 | 29 | 8 | ₹2,74,921 | ₹2.0 L–₹3.5 L | 50 % |
| Bandra West | 108 | 39 | 11 | ₹4,49,842 | ₹3.5 L–₹5.5 L | 50 % |
| Powai | 113 | 31 | 8 | ₹3,89,348 | ₹3.0 L–₹4.8 L | 50 % |
| Indiranagar | 59 | 29 | 8 | ₹3,00,404 | ₹2.2 L–₹3.8 L | 50 % |
| Koramangala | 35 | 26 | 7 | ₹2,40,432 | ₹1.8 L–₹3.0 L | 50 % |
| Banjara Hills | 37 | 18 | 6 | ₹1,99,439 | ₹1.5 L–₹2.5 L | 49 % |
| Sector 18 Noida | 40 | 13 | 4 | ₹1,59,943 | ₹1.2 L–₹2.0 L | 50 % |
| Salt Lake | 32 | 12 | 2 | ₹1,19,954 | ₹0.9 L–₹1.5 L | 50 % |
| Velachery | 27 | 10 | 2 | ₹1,04,461 | ₹0.8 L–₹1.3 L | 49 % |

Ranked order: Bandra West > Powai > Lajpat Nagar > Indiranagar > Connaught Place > Koramangala > Banjara Hills > Sector 18 Noida > Salt Lake > Velachery. This matches the order of the spec's band table.

Rules for placing these counts:
- Counts include both first payments of members who joined in the last 30 days and renewal second payments that fall in the window.
- Annual payments sit mostly 30–90 days ago, about 7 % of a gym's annual members in the window. Quarterly payments are about 13 % in the window. Monthly counts are solved for the midpoint.
- Day 0 (today) and day −7 (same weekday last week) are placed deliberately (§6). All other in-window payments are spread across the remaining days with the weekday multipliers.
- Midpoint targets leave ±50 % of each band as headroom, so random placement within ±5 minutes never crosses a boundary.

## 4. Payments total (V6)

5,000 first payments + 1,000 renewal payments = **6,000**, the V6 upper bound (inclusive). Scenario C uses existing Salt Lake payments, never extra rows (T-02). Simulator payments carry `source = 'simulator'` and are removed by Reset (D-2). V6 is a seed-time check, as noted in README Known Limitations.

## 5. Open sessions (V5, V8, V9) — T-03

| Gym | Open | Capacity | Occupancy |
|---|---|---|---|
| Bandra West | 276 | 300 | 92.0 % (Scenario B, breach) |
| Powai | 12 | 250 | 4.8 % |
| Lajpat Nagar | 10 | 220 | 4.5 % |
| Indiranagar | 9 | 200 | 4.5 % |
| Connaught Place | 8 | 180 | 4.4 % |
| Koramangala | 8 | 180 | 4.4 % |
| Banjara Hills | 7 | 160 | 4.4 % |
| Sector 18 Noida | 6 | 140 | 4.3 % |
| Salt Lake | 5 | 120 | 4.2 % |
| Velachery | 0 | 110 | 0 % (Scenario A) |
| **Total** | **341** | | V5 band 100–350 ✓ · V8 = 276 ✓ · V9 = 0 ✓ |

- All open sessions start within the last 90 minutes. Where the seed runs outside a gym's operating window, they are placed inside the gym's most recent operating window instead (N-03). Bandra's 276 are always within 90 minutes, as Scenario B requires.
- Each open session belongs to a distinct active, healthy member (partial unique index: at most one open session per member).

## 6. Anomaly scenarios

| Scenario | Construction |
|---|---|
| A — Velachery `zero_checkins` | Last check-in = seed time − 2 h 10 min − random(0–20 min); no open sessions; today's history for gyms 1–9 runs right up to seed time (N-10) |
| B — Bandra `capacity_breach` | 276 open sessions → 92 % > 90 % |
| C — Salt Lake `revenue_drop` | Same weekday last week: 8 payments = 6 monthly + 2 quarterly = **₹16,992** (≥ ₹15,000). Today: 1 monthly = **₹1,499** (≤ ₹3,000). Drop 91 %. These rows count towards Salt Lake's 30-day plan counts in §3 |
| Other gyms | For each, today's seeded revenue (up to seed time) ≥ its revenue on the same weekday last week, so `revenue_drop` cannot fire (T-07) |

## 7. Churn segment (V7)

| Tier | last_checkin_at | Target | Spec minimum |
|---|---|---|---|
| HIGH | 45–60 days ago | 170 | 150 |
| CRITICAL | 61–89 days ago | 95 | 80 |
| **Total** | | **265** | V7 ≥ 230 ✓ |

- Distributed across gyms in proportion to active members.
- Each churn member joined at least 7 days before their last visit. Their last check-in row is closed at +45–90 min. They have no later rows and are excluded from simulator selection.

## 8. Check-in volume (V4) — T-06

| Gym | Avg / day | 90-day total | Peak-hour arrivals (Mon, 07–10) |
|---|---|---|---|
| Lajpat Nagar | ~383 | ~34,450 | ~46 |
| Connaught Place | ~324 | ~29,150 | ~39 |
| Bandra West | ~442 | ~39,750 | ~53 |
| Powai | ~353 | ~31,800 | ~43 |
| Indiranagar | ~324 | ~29,150 | ~39 |
| Koramangala | ~294 | ~26,500 | ~35 |
| Banjara Hills | ~265 | ~23,850 | ~32 |
| Sector 18 Noida | ~236 | ~21,200 | ~28 |
| Salt Lake | ~177 | ~15,900 | ~21 |
| Velachery | ~147 | ~13,250 | ~18 |
| **Total** | **~2,944** | **~265,000** | V4 band 250k–300k ✓ |

- Weight-hours per full operating day = 10.025 (sum of hourly multipliers × block length). The average weekday multiplier is 0.8286, so Monday volume ≈ mean ÷ 0.8286.
- About 249,500 member-days fall inside the window, so 265k check-ins need ≈ 1.06 visits per member-day. Members are therefore allowed a second, non-overlapping session on some days (morning + evening) to reach the volume. This trade-off is listed in Known Limitations.
- Rows are inserted in `checked_in` order so the BRIN index stays effective (T-13).
- `members.last_checkin_at` is reconciled from `max(checked_in)` in one set-based UPDATE.

## 9. Reproduction

The figures above come from a calibration script (Python, run during Gate 1). The same numbers are encoded in `packages/contracts/src/seed-targets.js` and asserted by `scripts/validate-seed` (P2.8).

```
Active 4298 (V3 4100-4400), inactive 469, frozen 233
Total open: 341 (V5 100-350)
first payments 5000 + renewals 1000 = 6000
member-days in window ~249,500; 265,000 check-ins -> 1.06 visits per member-day
avg weekday multiplier 0.8286; daily mean 2944 check-ins; Monday ~3554
```
