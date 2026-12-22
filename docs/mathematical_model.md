# Mathematical Model — Single Source of Truth

Group 6 · Linear Optimization (Dr. Noshkaran) · *Optimal Energy Management Using Linear Programming*

This document defines the LP. The code (`src/model.py`), the exact simplex (`src/simplex.py`), the
documentation and the presentation all follow it. Numerical values quoted elsewhere are produced by
`python run_all.py`; none are typed by hand.

---

## 1. From the real problem to an LP

A small commercial building must cover its electricity demand in every hour of one day. It can buy
electricity from the grid, use its rooftop solar output, and shift energy in time with a battery. The
grid price changes during the day. We choose the hourly energy flows that cover demand at the **lowest
purchase cost**.

Every physical rule is linear in the energy flows (sums, differences, fixed efficiency factors, fixed
upper limits), and the cost is price × quantity. There are no products of decision variables, no
on/off decisions and no integrality, so the problem is a **Linear Program**.

## 2. Sets and time convention

`t = 1, …, T`, one-hour periods. Period `t` covers clock time `[(t−1):00, t:00)`.

* **Instance A** — `T = 24`, the full day (`data/energy_data_24h.csv`).
* **Instance B** — `T = 6`, the contiguous window 12:00–18:00, i.e. periods 13–18 of instance A
  renumbered `t = 1..6` (`data/energy_data_6h.csv`, column `source_t`). Same parameters. It has its
  *own* initial and terminal condition `s_0 = s_6 = S_0`, so its optimal cost is the cost of an
  independent 6-hour problem, **not** a slice of the 24-hour optimum.
  The window was chosen because it contains hours with solar surplus (A_t > D_t at 12:00–14:00), a
  rising price toward the evening peak, and positive solar availability in all six hours.

Because each period lasts one hour, an energy in kWh per period equals an average power in kW.

## 3. Parameters (`src/data.py`)

| Symbol | Meaning | Value / source |
|---|---|---|
| `D_t` | demand in hour t [kWh] | synthetic office-type profile |
| `A_t` | available solar energy in hour t [kWh] | 8 kW × 0.95 × half-sine (sunrise 06:00, sunset 20:00), 0 at night, ≤ 8 |
| `p_t` | grid purchase price [EUR/kWh] | synthetic time-of-use profile |
| `B` | battery energy capacity | 20 kWh |
| `C_max` | max charging energy per hour | 5 kWh |
| `D_max` | max discharging energy per hour | 5 kWh |
| `η_c`, `η_d` | charge / discharge efficiency | 0.95, 0.95 |
| `S_0` | initial and required final battery energy | 10 kWh |

All data are **illustrative and synthetic** (EUR), deterministic (no random numbers).

## 4. Decision variables (all ≥ 0)

| Variable | Physical meaning |
|---|---|
| `g_t` | energy bought from the grid in hour t |
| `r_t` | solar energy actually used (to serve load or to charge); `A_t − r_t` is curtailed |
| `c_t` | energy taken in by the battery charger in hour t (drawn from the bus) |
| `d_t` | energy delivered by the battery to the bus in hour t |
| `s_t` | energy stored at the end of hour t |

`s_0 = S_0` is a number, not a variable. Vector layout in code: `x = [g | r | c | d | s]` (5T entries).

## 5. The LP

$$\min\; Z=\sum_{t=1}^{T} p_t\,g_t$$

subject to, for all t:

| | Constraint | Dual variable |
|---|---|---|
| (A) energy balance | `g_t + r_t + d_t − c_t = D_t` | `λ_t` (free) |
| (C) battery dynamics | `s_t − s_{t−1} − η_c c_t + d_t/η_d = 0`, with `s_0 = S_0` moved to the RHS for t = 1 | `μ_t` (free) |
| (H) terminal | `s_T = S_0` | `ν` (free) |
| (B) solar | `r_t ≤ A_t` | `α_t ≤ 0` |
| (D) capacity | `s_t ≤ B` | `β_t ≤ 0` |
| (E) charging | `c_t ≤ C_max` | `γ_t ≤ 0` |
| (F) discharging | `d_t ≤ D_max` | `δ_t ≤ 0` |
| | `g, r, c, d, s ≥ 0` | |

Lower limits `0 ≤ r_t, s_t, c_t, d_t` are the nonnegativity bounds. Size: 5T variables, 2T+1
equalities, 4T inequalities (T = 24: 120 / 49 / 96; T = 6: 30 / 13 / 24).

**Verification remarks on the given formulation.**
1. The formulation is consistent: with `S_0 ≤ B` the grid-only schedule (`g = D`, `r = c = d = 0`,
   `s_t = S_0`) satisfies every constraint, so the LP is feasible; the objective is bounded below by 0
   because `p_t > 0` and `g_t ≥ 0`. An optimum therefore exists.
2. Grid export is not modelled; surplus solar must be stored or curtailed (`r_t < A_t`).
   (A separate six-hour extension with export is described in `assumptions_and_limitations.md`.)
3. The terminal condition prevents the optimizer from "selling" the initial stored energy for free.
4. **Simultaneous charging and discharging is not excluded.** Doing both in the same hour wastes energy
   (round-trip factor η_cη_d ≈ 0.9025); since curtailment is free there is normally no incentive, but the
   LP does not forbid it and alternative optima may contain it. `analysis.simultaneous_charge_discharge`
   checks every solution and the result is reported, not hidden.

## 6. Standard form, initial basis and choice of simplex method

### 6.1 Standard form
Add a slack `σ ≥ 0` to each of the 4T inequalities: `r_t + σ^r_t = A_t`, `s_t + σ^s_t = B`, `c_t + σ^c_t = C_max`,
`d_t + σ^d_t = D_max`. The system becomes `[A_eq 0; A_ub I] (x, σ) = (b_eq, b_ub)`, `x, σ ≥ 0`, with

* m = (2T+1) + 4T = **6T+1 rows** and n = 5T + 4T = **9T columns** (T = 6: 37 × 54);
* every right-hand side ≥ 0 (demands, S_0, 0, capacities).

Equalities are kept as equalities; inequalities become equalities through slacks.

### 6.2 Constructing a feasible basis (verified in `src/simplex.py::initial_basis`)
A basis needs exactly m = 6T+1 linearly independent columns.

* **Stage 1 — 6T natural basic variables:** `g_t` on balance row t, `s_t` on dynamics row t, and each
  slack on its own capacity row. Pivoting them in (Gauss–Jordan) expresses
  `g_t = D_t − r_t − d_t + c_t` and `s_t = S_0 + Σ_{k≤t}(η_c c_k − d_k/η_d)`.
* After Stage 1 the **terminal row** has no basic variable. Substituting `s_T` gives the canonical row
  `Σ_t (η_c c_t − d_t/η_d) = 0` (RHS = 0). The code asserts that the tableau row equals this
  analytic form exactly.
* **Stage 2 — one degenerate pivot:** enter the smallest-index column with a nonzero entry in that row
  (`c_1`, pivot element η_c = 19/20). Because the row's RHS is 0, the pivot multiplies/subtracts a zero
  RHS: every RHS and the objective value are unchanged, so feasibility is kept whatever the pivot sign.
  `c_1` is basic **at value 0**. This is exactly what Phase I would do with an artificial variable on
  the terminal row: the artificial would start at 0 and leave in one degenerate pivot, so no
  Phase I objective iterations are needed.

The code then verifies the 37×37 basis matrix independently on the **original** A:
exact rank = 37 (nonsingular; numpy condition number also reported), `x_B = B⁻¹b ≥ 0`, `x_B` equals the
tableau RHS, and the basic solution is exactly the grid-only schedule. If any of these checks failed the
code would stop (assertion) and a Phase I with artificial variables would be used instead; they pass.

### 6.3 Reduced costs of the initial basis (derived, then checked numerically)
Let `y = c_Bᵀ B⁻¹` (solve `Bᵀy = c_B`). With basic variables `g_t` (cost p_t), `s_t`, all slacks
(cost 0) and `c_k` (here k = 1):

* `g_t` basic ⇒ `λ_t = p_t`; slacks basic ⇒ `α_t = β_t = γ_t = δ_t = 0`;
* `s_t` basic, t < T: column has +1 in dynamics t and −1 in dynamics t+1 ⇒ `μ_t = μ_{t+1}`; `s_T` basic ⇒
  `μ_T + ν = 0`. So all `μ_t = μ` and `ν = −μ`;
* `c_k` basic: `0 − (−λ_k − η_c μ) = 0` ⇒ `μ = −p_k/η_c`.

Reduced costs `z_j − c_j = yᵀA_j − c_j` of the nonbasic columns (all have `c_j = 0`):

$$z_{r_t}-c_{r_t}=p_t,\qquad z_{c_t}-c_{c_t}=p_k-p_t,\qquad z_{d_t}-c_{d_t}=p_t-\frac{p_k}{\eta_c\eta_d}.$$

A positive value means the variable can lower the cost. (`src/simplex.py` and the result files store the
opposite sign, `c_j − z_j`; the slides and documents show `z_j − c_j`.)

So the discharge values are **not** simply p_t: discharging in hour t saves p_t but, through the
dynamics and terminal rows, must be replaced by extra charging in hour k at cost p_k/(η_cη_d). In the
6-hour instance `z_j − c_j < 0` for `d_1, d_2, d_3`, and `> 0` for `d_4, d_5, d_6`. `src/simplex.py` computes the
reduced costs (i) from the tableau z-row, (ii) from `Bᵀy = c_B`, (iii) from this formula, and asserts
that the three agree exactly.

### 6.4 Primal or dual simplex?
* **Primal simplex** starts from a *primal-feasible* basis (`x_B = B⁻¹b ≥ 0`) and keeps primal feasibility
  while improving the objective; it stops when all `z_j − c_j ≤ 0` (minimization).
* **Dual simplex** starts from a *dual-feasible* basis (all `z_j − c_j ≤ 0`) that may be primal
  infeasible, keeps dual feasibility, and pivots to remove negative basic values until the basis is
  also primal feasible.

The verified initial basis is primal feasible (`x_B ≥ 0`) but not dual feasible (`z_j − c_j = p_t > 0` for `r_t`).
It is therefore a ready starting point for the primal simplex, while the dual simplex would need a
different starting basis with all `z_j − c_j ≤ 0`; no such basis is evident from the
structure of the model. We therefore use the **primal simplex for the manual 6-hour demonstration**.

For the 24-hour model we use HiGHS's **dual revised simplex** (`linprog(method="highs-ds")`). A
production solver presolves the model and builds its own starting basis internally; its choice of
algorithm says nothing about what is convenient by hand. HiGHS interior point (`highs-ipm`) is run as
an independent cross-check. The numerical solve is not a substitute for the manual demonstration.

### 6.5 Pivot rule and termination
Bland's rule is used for both choices: the entering variable is the **smallest-index** nonbasic column
with `z_j − c_j > 0`; among rows tied for the minimum ratio, the leaving variable is the basic
variable with the **smallest index**. Bland's rule guarantees termination even under degeneracy.
(Dantzig's rule, largest `z_j − c_j`, with a tie-break is *not* guaranteed to avoid cycling and is not used.)
Index order = column order `g, r, c, d, s, σ^r, σ^s, σ^c, σ^d`. Arithmetic is exact (`fractions.Fraction`).

## 7. Dual LP of *this* model

Primal: min cᵀx, `A_eq x = b_eq`, `A_ub x ≤ b_ub`, x ≥ 0. Dual: max `b_eqᵀy_eq + b_ubᵀy_ub`,
`A_eqᵀy_eq + A_ubᵀy_ub ≤ c`, `y_eq` free, `y_ub ≤ 0`. Written out:

$$\max\;\sum_t D_t\lambda_t + S_0\mu_1 + S_0\nu + \sum_t\big(A_t\alpha_t + B\beta_t + C_{\max}\gamma_t + D_{\max}\delta_t\big)$$

| primal column | dual constraint |
|---|---|
| `g_t` | `λ_t ≤ p_t` |
| `r_t` | `λ_t + α_t ≤ 0` |
| `c_t` | `−λ_t − η_c μ_t + γ_t ≤ 0` |
| `d_t` | `λ_t + μ_t/η_d + δ_t ≤ 0` |
| `s_t`, t < T | `μ_t − μ_{t+1} + β_t ≤ 0` |
| `s_T` | `μ_T + ν + β_T ≤ 0` |

`λ_t, μ_t, ν` free (equalities); `α, β, γ, δ ≤ 0` (≤ constraints in a minimization).

**Sign convention in SciPy.** HiGHS reports `res.eqlin.marginals` and `res.ineqlin.marginals` as the
sensitivity ∂Z*/∂b of the optimal value to each right-hand side. With the constraints written exactly as
above these are the dual values `λ, μ, ν` and `α, β, γ, δ` with **no sign change**; inequality marginals
are ≤ 0.

**Interpretation (derivatives of the optimal cost, valid while the basis stays optimal):**
* `λ_t` — EUR per extra kWh of demand in hour t (marginal cost of electricity at the bus; `λ_t ≤ p_t`).
* `−α_t` — value of one more kWh of available solar in hour t.
* `−β_t` — value of one more kWh of battery capacity *in hour t's capacity row*; the value of a larger
  battery overall is `−Σ_t β_t` (B appears in every row).
* `−γ_t`, `−δ_t` — value of one more kWh of charging / discharging allowance in hour t.
* `μ_t` — value (in EUR, sign per row orientation) of stored energy at the end of hour t.

Weak duality: every dual-feasible value ≤ every primal-feasible cost. Strong duality: at optimum they are
equal; `analysis.validate` checks `primal = dual` within tolerance and checks complementary slackness.
Because the primal optimum can be degenerate, the optimal dual need not be unique: HiGHS returns one
optimal dual solution, and we interpret it as such.

## 8. Assumptions (see `assumptions_and_limitations.md`)
Perfect 24 h forecasts; constant efficiencies; no self-discharge or degradation cost; no export; demand
must be met exactly (no load shedding); energy-only tariff (no demand charges); hourly resolution.
