# Presentation Script (target about 22 min, 5 speakers)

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
| 11 | Standard form and the starting basis | Soroush | –9:00 | All constraints as equations, each beside its row of A. A is (6T+1)×9T = 37×54, so 37 basic variables. Next ×4: pick g, s, c_1 (one column of the c group), slacks; each group lights up and its columns appear in B. Claim: B is invertible. |
| 12 | Why this basis is invertible | Soroush | –10:45 | Five steps (Next, or click a step). 1: battery rows: s columns give k_1=…=k_6=−k_7, the c_j column gives k_j=0; d_j the same. 2: balance and limit rows own a unique 1, so all 37 rows are independent. 3: P and U_t clear the other blocks: det B = det H. 4: expand H along the c_1 column: det H = −η_c·det M; reduce M from the last column to a 2×2 with row operations: det M = −1, so det H = η_c = 0.95. 5: r_t = g_t + its slack, so it cannot replace c_1. |
| 13 | Basic solution, duals, reduced costs | Soroush | –12:15 | Five steps (Next, or click a step). 1: set the 17 nonbasic variables to 0; terminal → dynamics → balance → limits give s=S_0, c_1=0, g=D and the slacks, all ≥ 0: feasible. 2: basic variables have z_j−c_j=0; a slack's z−c is its row's dual, so α=β=γ=δ=0. 3: g and s are positive, so CSC gives equalities; c_1 is 0, so use that it is basic. 4: λ_t=p_t, μ=−p_1/η_c, ν=p_1/η_c. 5: z_j−c_j = wᵀA_j − c_j for r, c, d; z−c of r_1 is p_1 > 0 ⇒ not optimal. The next slides keep the same z−c convention. |
| 14 | Six-hour sub-model, degeneracy, Bland | Mehrshad | –13:00 | Separate LP with its own s_0 = s_6 = S_0; price vector; degenerate start; Bland's rule for entering and leaving. The 24 h results are from HiGHS, not this tableau. |
| 15 | Reduced costs and entering variable | Mehrshad | –13:30 | Coloured = eligible (z−c > 0). Bland picks the smallest index (r_1), not the largest (r_6). Ratio test → g_1 leaves. |
| 16 | Tableau iterations | Mehrshad | –15:00 | Classroom tableau (rows = basic variables, all columns + RHS, objective row). Show iteration 1, one battery pivot, the last pivot and the optimal tableau. |
| 17 | Optimality certificate | Mehrshad | –15:30 | All final z−c ≤ 0; exact z* equals HiGHS; final multipliers equal HiGHS duals. |
| 18 | 24-hour schedule | Mohammad | –16:30 | Optimal vs grid-only vs solar-only cost. HiGHS is the solver software; highs-ds = dual revised simplex (its iterations are not the 18 manual pivots); highs-ipm = interior point cross-check. |
| 19 | Dual of this model | Mohammad | –17:15 | Free duals for equalities, ≤ 0 for upper limits; SciPy marginals are these duals without sign change. |
| 20 | Economic interpretation | Mohammad | –18:15 | λ_t vs p_t; value of solar; value of battery capacity; complementary slackness; strong duality gap ≈ 0. |
| 21 | Explore the schedule | Mohammad | –18:45 | Tell the day as a story with the slider: 03:00 (cheap: buy and charge), 13:00 (solar plus charging), 17:00 (discharge covers the load, no grid, λ_t < p_t), 20:00 (battery empty). Skip this slide if time is short. |
| 22 | Code pipeline | Faraz | –19:15 | What each module does: data → model → solve → analysis → export/report; run_all.py coordinates; simplex.py is the six-hour branch. Click solve.py or one other module, not all. HiGHS is the software, highs-ds and highs-ipm two of its algorithms. 24 h: highs-ds cross-checked by highs-ipm. 6 h: our exact tableau checked against highs-ds. |
| 23 | Code excerpts | Faraz | –19:45 | How selected steps are implemented, in three stages. Formulation: objective vector, balance rows. Optimization: HiGHS call through linprog; Bland's rule from our own six-hour simplex (code stores c − z, so < 0 there is z − c > 0 on the slides). Interpretation and verification: split the vector, then two example checks (balance = primal feasibility, strong duality). Open two or three tabs, not all. |
| 24 | Validation & limitations | Faraz | –20:15 | Every constraint checked; simultaneous charge/discharge checked in every solution (none found); main assumptions. Bridge: "we assumed no export; let us relax that one." |
| 25 | Extension: selling surplus solar | Mohammad | –20:55 | "Now that we have covered our main energy-management problem, let's make the scenario a little more realistic. What happens if the building can sell its unused solar electricity back to the grid instead of simply wasting it?" Three changes only: e_t ≥ 0, r_t + e_t = A_t, revenue term in the objective. Still an LP. |
| 26 | Six-hour results with export | Mohammad | –21:45 | Six-hour model, not the 24 h result; same data, illustrative selling price. Read the four figures. The saving is small because the original optimum already used all its solar; selling pays only when p_sell exceeds the solar shadow price −α_t (link to slide 20). |
| 27 | Conclusions | Faraz | –22:15 | Four takeaways. |
| 28 | References | — | — | |
| 29 | Thank you | — | — | Last spoken slide; leave visible during questions. |
| 30 | Appendix | — | — | 24 h data table — backup for questions. |

## Likely questions and where the answer is
* *Why is no Phase I needed?* — `mathematical_model.md` §6.2; slide 11 (natural basis, no artificial variables).
* *Why not dual simplex by hand?* — §6.4: the starting basis is not dual feasible; no obvious dual-feasible basis.
* *Why is z_j − c_j of d_t not simply p_t?* — §6.3 derivation; terminal + dynamics rows tie discharge to recharging in hour 1.
* *What does λ_t mean, and why can it be below p_t?* — `duality_analysis.md`; finite-difference check confirms λ_t.
* *Can the battery charge and discharge simultaneously?* — `assumptions_and_limitations.md`.
* *Why does selling solar save so little?* — slide 26: no solar was unused in the original six-hour optimum; see the extension section of `assumptions_and_limitations.md`.
* *Is the dual unique?* — 6 h optimum is nondegenerate (unique dual); the 24 h optimum is degenerate, so HiGHS's dual is one optimal dual.
* *How does the solver differ from our tableau?* — presolve, revised (matrix-factor) simplex, own start basis; same optimum.
