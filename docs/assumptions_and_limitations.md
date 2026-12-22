# Assumptions and Limitations

The model is deliberately a **pure linear program**: no binary or integer variables are used.
Each assumption below is stated with its consequence and how the project checks or discloses it.

| Assumption | Why it is made | Consequence / what would change |
|---|---|---|
| **Perfect 24 h forecast** of demand, solar and price | Deterministic LP; focus of the course | Real operation needs forecasts; errors would require re-optimisation (rolling horizon) or stochastic/robust models. |
| **Hourly resolution** | One period = 1 h, so kWh per period = average kW | Sub-hourly peaks and power limits within the hour are not represented. |
| **Constant efficiencies** η_c = η_d = 0.95 | Keeps dynamics linear | Real efficiency depends on power and state of charge. |
| **No self-discharge**, no degradation cost | No objective term other than grid cost (as specified) | Battery cycling looks "free" apart from round-trip losses; adding a degradation cost p_deg·(c_t+d_t) would keep the LP linear but was intentionally not added. |
| **No grid export / no feed-in revenue** | Building only buys electricity | Surplus solar must be stored or curtailed (r_t < A_t). Relaxed only in the separate six-hour extension below. |
| **Demand met exactly** (no unmet load) | Energy balance is an equality | Infeasible if supply limits could not cover demand — not the case here because grid purchase is unlimited. |
| **Unlimited grid connection**, energy-only tariff | No demand charge, no import limit | A demand charge (cost on max g_t) is still LP-representable via an auxiliary variable, but was not added. |
| **Terminal energy = initial energy** (S_0 = 10 kWh) | Prevents using pre-stored energy for free | Results depend on S_0; a different end-of-day value of stored energy would change the schedule. |
| **Synthetic data (EUR)** | Reproducibility; no claim about any real market | Numbers illustrate the method, not a specific building or tariff. |

## Simultaneous charging and discharging
The constraints allow `c_t > 0` and `d_t > 0` in the same hour. Doing both loses energy
(round trip η_cη_d ≈ 0.9025). Because curtailment is free and prices are positive there is usually no
incentive to do it, **but this is not a mathematical guarantee for every instance**: in degenerate cases
an optimal solution with simultaneous operation can exist with the same cost, and in variants (e.g.
negative prices or a forced-consumption requirement) it could even be strictly beneficial in the model
though physically impossible. This formulation does not enforce mutually exclusive charging and
discharging; exact either/or operation would require binary variables (a MILP), which this project
intentionally does not use.

**What we did:** `src/analysis.py::simultaneous_charge_discharge` checks every hour of every computed
solution with tolerance 1e-6, and the result is written to `results/optimization_results.json`
(`simultaneous_charge_discharge`) and shown in the presentation. For the data in this project the
list is empty for both the 24 h and 6 h instances (see the generated file). Had it been non-empty we
would have reported the hours rather than deleting the values.

## Extension: six-hour model with solar export
`src/solar_export.py` builds a separate LP from the original six-hour matrices. It adds `e_t >= 0`, replaces
`r_t <= A_t` by `r_t + e_t = A_t`, and minimises `sum_t (p_buy_t g_t - p_sell_t e_t)`. The original 24 h and
6 h models and results are unchanged.

* **The selling price is an illustrative assumption**, not a market tariff: 80 % of the same hour's purchase
  price, rounded to 0.001 EUR/kWh (`SELL_TO_BUY_RATIO`). The saving depends strongly on this choice;
  `results/solar_export_6h.json` lists the saving for several ratios.
* The original six-hour optimum curtails no solar. Export therefore pays only in hours where the selling price
  exceeds the value of solar inside the building (the dual `-alpha_t` of the original model).
* Only solar can be exported, so exports are bounded by `A_t`. The model does not forbid importing and exporting
  in the same hour; the solution is checked for it and the result is reported (none for this data). With
  `p_sell_t < p_buy_t` it is never profitable: using one more kWh of solar on site instead of selling it, and
  buying one less, lowers the cost by `p_buy_t - p_sell_t`.

## Duals / shadow prices
Shadow prices are derivatives of the optimal cost: valid only for small changes that keep the optimal
basis optimal. Where the optimum is degenerate the optimal dual is not unique; HiGHS reports one
optimal dual solution (the exact tableau for 6 h reproduces the same one).

## Solver vs. hand method
HiGHS (`highs-ds`) applies presolve and its own internal basis, scaling and pivoting strategies.
Its iteration count is not comparable with the number of Bland pivots of the manual 6-hour tableau (`n_iterations` in `results/simplex_iterations.json`), and a
solver run does not demonstrate simplex steps — the demonstration is `src/simplex.py`.
