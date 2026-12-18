# Presentation Script (target 17–18 min, 5 speakers)

Speaker allocation is a suggestion; adjust within the group. Times are cumulative targets.
Numbers are shown on the slides from `results.js` — speakers should read them from the slide, not
memorise them, so the talk stays consistent with any re-run.

| # | Slide | Speaker | Time | Key points |
|---|---|---|---|---|
| 1 | Title | Faraz | 0:00–0:30 | Course, professor, Group 6, members. One sentence: "we turn a building's daily energy decisions into an LP, solve it, and interpret it." |
| 2 | Why schedule energy at all? | Faraz | –1:30 | Price varies during the day; solar peaks at noon, demand and prices peak later; a battery shifts energy in time at a loss. |
| 3 | Problem definition | Faraz | –2:15 | Inputs (D_t, A_t, p_t, battery specs), decisions, objective: meet all demand at minimum purchase cost. |
| 4 | System and energy flows | Faraz | –3:00 | Walk along the diagram: inflows to the bus = outflows; charge/discharge losses; curtailment; no export. |
| 5 | Modelling assumptions | Danial | –3:45 | Perfect forecast, hourly, constant efficiency, no export, no degradation cost, terminal = initial energy. Synthetic EUR data. |
| 6 | Decision variables | Danial | –4:15 | g, r, c, d, s — physical meaning; s_0 is data. |
| 7 | Objective | Danial | –4:45 | Only grid purchases cost money; solar and battery cost nothing directly. |
| 8 | Constraints (step by step) | Danial | –6:15 | Reveal each: balance, solar limit, dynamics (losses on both sides), terminal (why needed), capacity, power limits, nonnegativity. |
| 9 | Complete LP | Danial | –6:45 | Size: 5T variables, 2T+1 equalities, 4T inequalities; Greek letters = duals for later. |
| 10 | Why this is an LP | Soroush | –7:15 | Linear objective and constraints, continuous variables, no binaries — and the price we pay (simultaneous charge/discharge not excluded). |
| 11 | Primal vs dual simplex | Soroush | –8:00 | Primal: starts primal-feasible, keeps it, improves z. Dual: starts dual-feasible (all c̄ ≥ 0), keeps it, removes negative basic values. |
| 12 | Standard form & verified basis | Soroush | –9:15 | 37×54 for T=6; 36 natural basics; terminal row becomes Σ(η_c c − d/η_d)=0 with RHS 0; degenerate pivot on c_1; checks: rank 37, x_B ≥ 0 = grid-only schedule. "This is what Phase I would do in one step." |
| 13 | Choosing the method | Soroush | –10:00 | Reduced costs derived: r_t = −p_t, c_t = p_t − p_1, d_t = −p_t + p_1/(η_cη_d) — not simply −p_t. Primal feasible, not dual feasible ⇒ primal simplex by hand. HiGHS dual simplex for 24 h manages its own start. |
| 14 | Six-hour sub-model | Mehrshad | –10:30 | Periods 13–18 of the same data; own terminal condition, so not a slice of the 24 h optimum. |
| 15 | Initial reduced costs | Mehrshad | –11:00 | Read the chart: negative bars can improve z; Bland picks the smallest index. |
| 16 | Iteration navigator | Mehrshad | –12:30 | Show iteration 1 (solar replaces grid in hour 1: ratio test, pivot, row ops), then jump to a battery pivot (e.g. first d entering) and the last pivot. Mention Bland's rule guarantees termination. |
| 17 | Optimality certificate | Mehrshad | –13:00 | All final c̄ ≥ 0; exact z* equals HiGHS; final multipliers equal HiGHS duals. |
| 18 | 24-hour schedule | Mohammad | –14:00 | Optimal vs grid-only vs solar-only cost; where the battery charges and discharges; ds vs ipm agree. |
| 19 | Dual of this model | Mohammad | –14:45 | Free duals for equalities, ≤ 0 for upper limits; SciPy marginals are these duals without sign change. |
| 20 | Economic interpretation | Mohammad | –15:45 | λ_t vs p_t (λ below p when storage sets the marginal cost); value of solar; value of battery capacity; complementary slackness; strong duality gap ≈ 0. |
| 21 | Explore the schedule | Mohammad | –16:15 | Hover one evening hour: discharge covers load, λ_t. |
| 22–23 | Code → slides, excerpts | Faraz | –17:15 | Repo holds the full code; run_all.py → results.js. Show objective, balance constraint, solver call, extraction, validation — each tied to its equation. |
| 24 | Validation & limitations | Faraz | –17:45 | Every constraint checked; no simultaneous charge/discharge found (checked, not assumed); main assumptions. |
| 25 | Conclusions | Faraz | –18:15 | Four takeaways. |
| 26 | References | — | — | Leave visible during questions. |
| A, B | Appendix | — | — | Full initial tableau; 24 h data table — for questions. |

## Likely questions and where the answer is
* *Why is no Phase I needed?* — `mathematical_model.md` §6.2; slide 12.
* *Why not dual simplex by hand?* — §6.4: the starting basis is not dual feasible; no obvious dual-feasible basis.
* *Why are the d_t reduced costs not −p_t?* — §6.3 derivation; terminal + dynamics rows tie discharge to recharging in hour 1.
* *What does λ_t mean, and why can it be below p_t?* — `duality_analysis.md`; finite-difference check confirms λ_t.
* *Can the battery charge and discharge simultaneously?* — `assumptions_and_limitations.md`.
* *Is the dual unique?* — 6 h optimum is nondegenerate (unique dual); the 24 h optimum is degenerate, so HiGHS's dual is one optimal dual.
* *How does the solver differ from our tableau?* — presolve, revised (matrix-factor) simplex, own start basis; same optimum.
