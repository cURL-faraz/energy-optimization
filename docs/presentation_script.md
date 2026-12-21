# Presentation Script (target 18–19 min, 5 speakers)

Speaker allocation is a suggestion; adjust within the group. Times are cumulative targets.
Numbers are shown on the slides from `results.js` — speakers should read them from the slide, not
memorise them, so the talk stays consistent with any re-run.

| # | Slide | Speaker | Time | Key points |
|---|---|---|---|---|
| 1 | Title | Faraz | 0:00–0:30 | Course, professor, Group 6, members. One sentence: we model a building's daily energy decisions as an LP, solve the 24-hour model with HiGHS, work a 6-hour version by hand-style simplex, and interpret the dual. |
| 2 | Why schedule energy at all? | Faraz | –1:30 | Price varies during the day; solar peaks at noon, demand and prices peak later; a battery shifts energy in time at a loss. |
| 3 | Problem definition | Faraz | –2:15 | Inputs (D_t, A_t, p_t, battery specs), decisions, objective: meet all demand at minimum purchase cost. |
| 4 | System and energy flows | Faraz | –3:00 | Walk along the diagram: inflows to the bus = outflows; charge/discharge losses; curtailment; no export. |
| 5 | Modelling assumptions | Danial | –3:45 | Perfect forecast, hourly, constant efficiency, no export, no degradation cost, terminal = initial energy. Synthetic EUR data. |
| 6 | Decision variables | Danial | –4:15 | g, r, c, d, s — physical meaning; s_0 is data. |
| 7 | Objective | Danial | –4:45 | Only grid purchases cost money; solar and battery cost nothing directly. |
| 8 | Constraints (step by step) | Danial | –6:15 | Reveal each: balance, solar limit, dynamics (losses on both sides), terminal (why needed), capacity, power limits, nonnegativity. |
| 9 | Complete LP | Danial | –6:45 | Size: 5T variables, 2T+1 equalities, 4T inequalities. |
| 10 | Why this is an LP | Soroush | –7:15 | Linear objective and constraints, continuous variables; the formulation does not enforce mutually exclusive charge/discharge (that would need binaries, a MILP). |
| 11 | Standard form and the starting basis | Soroush | –8:45 | 37×54 for T=6. Build 37 independent columns: s_1..s_6 and c_1 for the 7 battery rows, g_t and slacks as unit columns; r_t excluded (A_r = A_g + A_σr); c_t/d_t alternatives need checking. det B: expand single-entry columns → H; one row operation → det H = η_c det L = η_c = 0.95. Invertible though degenerate. (Big M may be mentioned verbally.) |
| 12 | Basic solution, duals, reduced costs | Soroush | –10:15 | x_B = B⁻¹b: g=D, s=S_0, c_1=0 (basic at zero), slacks at limits; z_0. Bᵀy = c_B column by column: α=β=γ=δ=0, λ_t=p_t, μ=−p_1/η_c, ν=p_1/η_c (c_1 tight because basic, not by slackness). c̄_j = c_j − z_j. Primal feasible, not dual feasible ⇒ primal simplex. |
| 13 | Six-hour sub-model, degeneracy, Bland | Mehrshad | –11:00 | Separate LP with its own s_0 = s_6 = S_0; price vector; degenerate start; Bland's rule for entering and leaving. The 24 h results are from HiGHS, not this tableau. |
| 14 | Reduced costs and entering variable | Mehrshad | –11:30 | Red = eligible (c̄ < 0). Bland picks the smallest index (r_1), not the most negative (r_6). Ratio test → g_1 leaves. |
| 15 | Tableau iterations | Mehrshad | –13:00 | Classroom tableau (rows = basic variables, all columns + RHS, objective row). Show iteration 1, one battery pivot, the last pivot and the optimal tableau. |
| 16 | Optimality certificate | Mehrshad | –13:30 | All final c̄ ≥ 0; exact z* equals HiGHS; final multipliers equal HiGHS duals. |
| 17 | 24-hour schedule | Mohammad | –14:30 | Optimal vs grid-only vs solar-only cost. HiGHS is the solver software; highs-ds = dual revised simplex (its iterations are not the 18 manual pivots); highs-ipm = interior point cross-check. |
| 18 | Dual of this model | Mohammad | –15:15 | Free duals for equalities, ≤ 0 for upper limits; SciPy marginals are these duals without sign change. |
| 19 | Economic interpretation | Mohammad | –16:15 | λ_t vs p_t; value of solar; value of battery capacity; complementary slackness; strong duality gap ≈ 0. |
| 20 | Explore the schedule | Mohammad | –16:45 | Hover one evening hour: discharge covers load, λ_t. |
| 21–22 | Code → slides, excerpts | Faraz | –17:45 | Repo holds the full code; run_all.py → results.js. Objective, balance constraint, solver call, extraction, validation — each tied to its equation. |
| 23 | Validation & limitations | Faraz | –18:15 | Every constraint checked; simultaneous charge/discharge checked in every solution (none found); main assumptions. |
| 24 | Conclusions | Faraz | –18:45 | Four takeaways. |
| 25 | References | — | — | |
| 26 | Appendix B | — | — | 24 h data table — backup for questions. |
| 27 | Thank you | — | — | Final slide; leave visible during questions. |

## Likely questions and where the answer is
* *Why is no Phase I needed?* — `mathematical_model.md` §6.2; slide 11 (natural basis, no artificial variables).
* *Why not dual simplex by hand?* — §6.4: the starting basis is not dual feasible; no obvious dual-feasible basis.
* *Why are the d_t reduced costs not −p_t?* — §6.3 derivation; terminal + dynamics rows tie discharge to recharging in hour 1.
* *What does λ_t mean, and why can it be below p_t?* — `duality_analysis.md`; finite-difference check confirms λ_t.
* *Can the battery charge and discharge simultaneously?* — `assumptions_and_limitations.md`.
* *Is the dual unique?* — 6 h optimum is nondegenerate (unique dual); the 24 h optimum is degenerate, so HiGHS's dual is one optimal dual.
* *How does the solver differ from our tableau?* — presolve, revised (matrix-factor) simplex, own start basis; same optimum.
