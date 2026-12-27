# Programming rules

## Level
- training age: none=0, <6 mo=1, 6–24 mo=2, >2 y=3
- beginner: training age ≤1 or mean domain score <2.5
- intermediate: training age ≥2 and mean ≥2.5
- advanced: training age 3 and mean ≥4

## Splits (days/week)
2 → Full A/B · 3 → Full A/B/C · 4 → Upper/Lower ×2 · 5 → U/L ×2 + Conditioning & core ·
6 → 5 + Zone-2 day. Exercise count by session length: 30 min→4, 45→5, 60→6, 75+→7.

## Goal prescriptions (main lifts / accessories)
| Goal | Main | Accessory | Rest | Extras |
|---|---|---|---|---|
| strength | 4×4–6 @RIR2 | 3×8–10 | 150 s / 90 s | |
| muscle & tone | 3×8–12 @RIR2 | 3×10–15 | 90 s / 60 s | |
| fat loss | 3×10–12 @RIR2 | 3×12–15 | 60 s | 8–10 min interval finisher, step goal |
| endurance | 3×12–15 @RIR3 | 2×15–20 | 45 s | circuit style |
| general health | 3×8–12 @RIR2–3 | 2–3×10–15 | 75 s | 150 min/wk moderate cardio (WHO) |

Beginners: −1 set (min 2), RIR +1.

## Mesocycle (4 weeks)
W1 baseline · W2 +1 set on main lifts · W3 RIR −1 (heavier) · W4 deload (≈60 % sets, RIR 4).
Double progression: hit top of rep range on all sets → add the smallest load next session.

## Cardio by cardio score
1: 3×20 min brisk walk (talk test) · 2: 3×25–30 min Zone 2 · 3: 3×30 min + 1 interval session ·
4–5: 2×40 min Zone 2 + 1 HIIT (6×1 min hard / 2 min easy).

## Exercise selection
Each movement pattern (squat, hinge, lunge, h-push, v-push, h-pull, v-pull, core, glute, carry,
arms, calves, cardio) has candidates tagged with tier 1–3 and equipment. Pick the highest tier ≤
the domain-driven tier whose equipment the user has; rotate candidates across sessions A/B/C.
Weak upper score → incline/knee push-ups; no pull-up bar → rows/band pulldowns.

## Session-to-session progression (`src/lib/science/progression.ts`)
After each exercise she rates it **Easy / Just right / Hard**. The next session's target uses that rating and her last sets.

**Dumbbell steps.** Weights move along the dumbbells she owns:

| Dumbbells she has | Steps (kg per dumbbell) |
|---|---|
| Adjustable | 2, 4, 8, 12 … 32 |
| Up to 10 kg | 2, 4, 6, 8, 10 |
| Light | 1, 2, 3, 4 |

**Dumbbell exercises, muscle / tone / most goals: double progression.**
- **Just right:** +1 rep.
- **Easy:** +2 reps.
- **Top of the range reached:** up to the next dumbbell step, reps back to the bottom of the range.

**Dumbbell exercises, strength goal: weight first.** "Easy" moves straight to the next dumbbell step.

**Hard:** same weight. If she fell below the bottom of the range, one dumbbell step lighter.

**Bodyweight:**
- **Reps:** +2 for easy, +1 for just right.
- **Holds:** +10 s for easy, +5 s for just right.

**Starting weights** are set per movement (raises 2 kg, curls and overhead presses 4 kg, presses, rows and Romanian deadlifts 8 kg, hip thrusts 12 kg).
- ×2 for men.
- ×1.5 with 6+ months of training.
- Snapped to the nearest dumbbell step.

## Discomfort feedback (end of workout)
- After each workout she answers "Any pain or discomfort today?": body part(s) and which exercise (or "not sure" = every exercise that loads that part that day). Logged on the exercise as `pain`.
- Next time that body part is trained (within 2 weeks): every exercise loading it is one step lighter (one dumbbell step down, or −2 reps / −10 s).
- Pain again the next session that trains it (within 3 weeks): the exercise is swapped in the plan for a gentler one of the same movement that avoids the joint's risky tags (knee: deep_knee/jump/impact, lower back: spine, shoulder/neck: overhead, wrist: wrist, hip: deep_knee, ankle: jump/impact). Code: `src/lib/science/discomfort.ts`.
- No rep/weight logging: exercises not skipped are recorded at today's target.
