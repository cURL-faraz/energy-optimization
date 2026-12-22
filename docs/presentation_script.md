# Presentation Script (target about 20 min, 5 speakers)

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
| 20 | Explore the schedule | Mohammad | –16:45 | Tell the day as a story with the slider: 03:00 (cheap: buy and charge), 13:00 (solar plus charging), 17:00 (discharge covers the load, no grid, λ_t < p_t), 20:00 (battery empty). Skip this slide if time is short. |
| 21–22 | Code → slides, excerpts | Faraz | –17:45 | Repo holds the full code; run_all.py → results.js. Objective, balance constraint, solver call, extraction, validation — each tied to its equation. |
| 23 | Validation & limitations | Faraz | –18:15 | Every constraint checked; simultaneous charge/discharge checked in every solution (none found); main assumptions. Bridge: "we assumed no export; let us relax that one." |
| 24 | Extension: selling surplus solar | Mohammad | –18:55 | "Now that we have covered our main energy-management problem, let's make the scenario a little more realistic. What happens if the building can sell its unused solar electricity back to the grid instead of simply wasting it?" Three changes only: e_t ≥ 0, r_t + e_t = A_t, revenue term in the objective. Still an LP. |
| 25 | Six-hour results with export | Mohammad | –19:45 | Six-hour model, not the 24 h result; same data, illustrative selling price. Read the four figures. The saving is small because the original optimum already used all its solar; selling pays only when p_sell exceeds the solar shadow price −α_t (link to slide 19). |
| 26 | Conclusions | Faraz | –20:15 | Four takeaways. |
| 27 | References | — | — | |
| 28 | Thank you | — | — | Last spoken slide; leave visible during questions. |
| 29 | Appendix | — | — | 24 h data table — backup for questions. |

## Likely questions and where the answer is
* *Why is no Phase I needed?* — `mathematical_model.md` §6.2; slide 11 (natural basis, no artificial variables).
* *Why not dual simplex by hand?* — §6.4: the starting basis is not dual feasible; no obvious dual-feasible basis.
* *Why are the d_t reduced costs not −p_t?* — §6.3 derivation; terminal + dynamics rows tie discharge to recharging in hour 1.
* *What does λ_t mean, and why can it be below p_t?* — `duality_analysis.md`; finite-difference check confirms λ_t.
* *Can the battery charge and discharge simultaneously?* — `assumptions_and_limitations.md`.
* *Why does selling solar save so little?* — slide 25: no solar was unused in the original six-hour optimum; see the extension section of `assumptions_and_limitations.md`.
* *Is the dual unique?* — 6 h optimum is nondegenerate (unique dual); the 24 h optimum is degenerate, so HiGHS's dual is one optimal dual.
* *How does the solver differ from our tableau?* — presolve, revised (matrix-factor) simplex, own start basis; same optimum.
