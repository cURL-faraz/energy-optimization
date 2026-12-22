"""Exact tabular primal simplex for the six-hour instance (Bland's rule).

Purpose: an educational, fully traceable simplex run on the SAME LP that
model.py builds (no separate hand-made LP). Arithmetic is exact
(fractions.Fraction), so every tableau entry is a rational number and every
pivot can be checked by hand.

Standard form (docs/simplex_demonstration.md, Section 2):
    min c^T x   s.t.   [A_eq 0; A_ub I] [x; sigma] = [b_eq; b_ub],  x, sigma >= 0
    rows  : balance[1..T], dynamics[1..T], terminal, then the 4T capacity rows
    cols  : g, r, c, d, s (5T structural) then 4T slack variables sigma
Column order = Bland index order.

Initial basis (verified, not assumed):
    g_t  on balance[t],  s_t on dynamics[t],  slack_k on capacity row k   (6T)
    + one extra variable on the terminal row, entered by a degenerate pivot.

Pivot rule: Bland's rule for BOTH choices
    entering = smallest-index column with negative reduced cost
    leaving  = among rows attaining the minimum ratio, the row whose basic
               variable has the smallest index
which guarantees termination (no cycling).
"""
from __future__ import annotations

import json
from fractions import Fraction as F
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

from .model import LPModel, VAR_BLOCKS

ROOT = Path(__file__).resolve().parents[1]


# --------------------------------------------------------------------------
# Exact data
# --------------------------------------------------------------------------
def to_fraction(v: float) -> F:
    """Recover the exact rational behind a float coefficient (e.g. 1/0.95 -> 20/19)."""
    q = F(v).limit_denominator(10_000)
    assert abs(float(q) - v) < 1e-12, (v, q)
    return q


def fmt(q: F) -> str:
    return str(q.numerator) if q.denominator == 1 else f"{q.numerator}/{q.denominator}"


class Tableau:
    def __init__(self, A, b, cost, col_names, row_names):
        self.A = [list(r) for r in A]            # m x n  Fractions
        self.b = list(b)                          # m
        self.cost = list(cost)                    # reduced-cost row (n)
        self.neg_z = F(0)                         # cost-row RHS  = -z
        self.col_names = col_names
        self.row_names = row_names
        self.basis: list[int | None] = [None] * len(self.A)

    @property
    def m(self):
        return len(self.A)

    @property
    def n(self):
        return len(self.cost)

    @property
    def z(self) -> F:
        return -self.neg_z

    def pivot(self, r: int, j: int) -> list[str]:
        """Gauss-Jordan pivot on A[r][j]; returns the row operations as text."""
        piv = self.A[r][j]
        assert piv != 0, "pivot element must be nonzero"
        ops = []
        if piv != 1:
            self.A[r] = [a / piv for a in self.A[r]]
            self.b[r] = self.b[r] / piv
            ops.append(f"R{r + 1} <- R{r + 1} / ({fmt(piv)})")
        for i in range(self.m):
            if i != r and self.A[i][j] != 0:
                f = self.A[i][j]
                self.A[i] = [a - f * p for a, p in zip(self.A[i], self.A[r])]
                self.b[i] = self.b[i] - f * self.b[r]
                ops.append(f"R{i + 1} <- R{i + 1} - ({fmt(f)}) R{r + 1}")
        f = self.cost[j]
        if f != 0:
            self.cost = [a - f * p for a, p in zip(self.cost, self.A[r])]
            self.neg_z = self.neg_z - f * self.b[r]
            ops.append(f"z-row <- z-row - ({fmt(f)}) R{r + 1}")
        self.basis[r] = j
        return ops

    def solution(self) -> list[F]:
        x = [F(0)] * self.n
        for i, j in enumerate(self.basis):
            if j is not None:
                x[j] = self.b[i]
        return x

    def snapshot(self, decimals: int = 4) -> dict:
        return {
            "basis": [self.col_names[j] if j is not None else None for j in self.basis],
            "rows": [[round(float(a), decimals) for a in row] for row in self.A],
            "rhs": [round(float(v), decimals) for v in self.b],
            "reduced_costs": [round(float(v), decimals) for v in self.cost],
            "z": round(float(self.z), 6),
        }

    def exact_snapshot(self) -> dict:
        return {
            "basis": [self.col_names[j] if j is not None else None for j in self.basis],
            "rows": [[fmt(a) for a in row] for row in self.A],
            "rhs": [fmt(v) for v in self.b],
            "reduced_costs": [fmt(v) for v in self.cost],
            "z": fmt(self.z),
        }


def standard_form(model: LPModel):
    """Exact [A_eq 0; A_ub I], b, c with slack columns appended."""
    T = model.T
    n_struct = 5 * T
    n_slack = model.A_ub.shape[0]
    m_eq = model.A_eq.shape[0]
    A = []
    for i in range(m_eq):
        A.append([to_fraction(v) for v in model.A_eq[i]] + [F(0)] * n_slack)
    for k in range(n_slack):
        row = [to_fraction(v) for v in model.A_ub[k]] + [F(0)] * n_slack
        row[n_struct + k] = F(1)
        A.append(row)
    b = [to_fraction(v) for v in model.b_eq] + [to_fraction(v) for v in model.b_ub]
    c = [to_fraction(v) for v in model.c] + [F(0)] * n_slack
    slack_names = ["σ" + nm.replace("_cap", "") for nm in model.ub_names]
    col_names = list(model.var_names) + slack_names
    row_names = list(model.eq_names) + list(model.ub_names)
    return A, b, c, col_names, row_names


# --------------------------------------------------------------------------
# Small exact linear-algebra helpers (independent of the tableau code)
# --------------------------------------------------------------------------
def exact_rank(M: list[list[F]]) -> int:
    M = [list(r) for r in M]
    rank, rows, cols = 0, len(M), len(M[0])
    for c in range(cols):
        p = next((r for r in range(rank, rows) if M[r][c] != 0), None)
        if p is None:
            continue
        M[rank], M[p] = M[p], M[rank]
        for r in range(rows):
            if r != rank and M[r][c] != 0:
                f = M[r][c] / M[rank][c]
                M[r] = [a - f * b for a, b in zip(M[r], M[rank])]
        rank += 1
    return rank


def exact_det(M: list[list[F]]) -> F:
    """Exact determinant by Gaussian elimination (row swaps flip the sign)."""
    M = [list(r) for r in M]
    n, det = len(M), F(1)
    for c in range(n):
        p = next((r for r in range(c, n) if M[r][c] != 0), None)
        if p is None:
            return F(0)
        if p != c:
            M[c], M[p] = M[p], M[c]
            det = -det
        det *= M[c][c]
        for r in range(c + 1, n):
            if M[r][c] != 0:
                f = M[r][c] / M[c][c]
                M[r] = [a - f * b for a, b in zip(M[r], M[c])]
    return det


def exact_solve(M: list[list[F]], rhs: list[F]) -> list[F]:
    """Solve M y = rhs exactly (M square, nonsingular)."""
    n = len(M)
    aug = [list(M[i]) + [rhs[i]] for i in range(n)]
    for c in range(n):
        p = next(r for r in range(c, n) if aug[r][c] != 0)
        aug[c], aug[p] = aug[p], aug[c]
        pv = aug[c][c]
        aug[c] = [a / pv for a in aug[c]]
        for r in range(n):
            if r != c and aug[r][c] != 0:
                f = aug[r][c]
                aug[r] = [a - f * b for a, b in zip(aug[r], aug[c])]
    return [aug[i][n] for i in range(n)]


# --------------------------------------------------------------------------
# Initial basis: construction and verification
# --------------------------------------------------------------------------
def initial_basis(model: LPModel, A, b, c, col_names, row_names) -> tuple[Tableau, dict]:
    T = model.T
    m, n = len(A), len(c)
    n_struct = 5 * T
    tab = Tableau(A, b, c, col_names, row_names)
    snapshots = {"T0_original": tab.snapshot()}
    exact = {"T0_original": tab.exact_snapshot()}

    # Stage 1: 6T "natural" basic variables and their rows
    natural = []
    for t in range(1, T + 1):
        natural.append((t - 1, model.idx("g", t)))                 # balance[t] -> g_t
    for t in range(1, T + 1):
        natural.append((T + t - 1, model.idx("s", t)))             # dynamics[t] -> s_t
    for k in range(4 * T):
        natural.append((2 * T + 1 + k, n_struct + k))              # capacity row -> slack
    stage1_ops = []
    for r, j in natural:
        stage1_ops.append({"row": row_names[r], "var": col_names[j], "ops": tab.pivot(r, j)})
    snapshots["T1_canonical_6T"] = tab.snapshot()
    exact["T1_canonical_6T"] = tab.exact_snapshot()

    term = 2 * T                                                    # terminal row index
    assert tab.basis[term] is None
    # Check: the canonical terminal row is  sum_t (eta_c c_t - d_t/eta_d) = 0
    eta_c, eta_d = F(model.params.eta_c).limit_denominator(1000), F(model.params.eta_d).limit_denominator(1000)
    expected = [F(0)] * n
    for t in range(1, T + 1):
        expected[model.idx("c", t)] = eta_c
        expected[model.idx("d", t)] = -1 / eta_d
    terminal_row_ok = (tab.A[term] == expected) and tab.b[term] == 0
    assert terminal_row_ok, "canonical terminal row differs from analytic form"

    # Stage 2: degenerate pivot. Entering = smallest-index column with a
    # nonzero entry in the terminal row (consistent with Bland's index order).
    j_extra = next(j for j in range(n) if tab.A[term][j] != 0 and j not in tab.basis)
    piv_el = tab.A[term][j_extra]
    rhs_before = list(tab.b)
    z_before = tab.z
    extra_ops = tab.pivot(term, j_extra)
    rhs_unchanged = (tab.b == rhs_before)
    assert rhs_unchanged and tab.z == z_before, "degenerate pivot must not change RHS / z"
    snapshots["T2_initial_basis"] = tab.snapshot()
    exact["T2_initial_basis"] = tab.exact_snapshot()

    # ---- Independent verification of the 37 x 37 basis matrix ------------
    basis_cols = [tab.basis[i] for i in range(m)]
    assert None not in basis_cols and len(set(basis_cols)) == m
    Bmat = [[A[i][j] for j in basis_cols] for i in range(m)]           # ORIGINAL A
    rank = exact_rank(Bmat)
    Bf = np.array([[float(v) for v in row] for row in Bmat])
    x_B = exact_solve(Bmat, b)
    feasible = all(v >= 0 for v in x_B)
    assert rank == m, "basis matrix is singular"
    assert feasible, "initial basic solution is infeasible"
    assert x_B == tab.b, "tableau RHS must equal B^-1 b"

    # Expected physical schedule: buy all demand, battery idle at S0
    x_full = tab.solution()
    D = [to_fraction(v) for v in model.data["demand_kWh"]]
    grid_only = all(x_full[model.idx("g", t)] == D[t - 1] for t in range(1, T + 1)) and \
        all(x_full[model.idx("s", t)] == to_fraction(model.params.S0) for t in range(1, T + 1)) and \
        all(x_full[model.idx(blk, t)] == 0 for blk in ("r", "c", "d") for t in range(1, T + 1))

    # ---- Reduced costs, three independent ways ---------------------------
    # (i) the tableau's z-row after canonicalisation
    rc_tableau = list(tab.cost)
    # (ii) simplex multipliers y from B^T y = c_B, then c_j - y^T A_j
    c_B = [c[j] for j in basis_cols]
    BT = [[Bmat[i][k] for i in range(m)] for k in range(m)]
    y = exact_solve(BT, c_B)
    rc_dual = [c[j] - sum(y[i] * A[i][j] for i in range(m)) for j in range(n)]
    # (iii) closed form derived in docs/mathematical_model.md, Section 6.3
    p = [to_fraction(v) for v in model.data["price_EUR_per_kWh"]]
    k = int(col_names[j_extra].split("_")[1])                   # hour of the extra c_k
    assert col_names[j_extra].startswith("c_")
    rc_formula = [F(0)] * n
    for t in range(1, T + 1):
        rc_formula[model.idx("r", t)] = -p[t - 1]
        rc_formula[model.idx("c", t)] = p[t - 1] - p[k - 1]
        rc_formula[model.idx("d", t)] = -p[t - 1] + p[k - 1] / (eta_c * eta_d)
    rc_agree = rc_tableau == rc_dual == rc_formula
    assert rc_agree, "reduced costs disagree between tableau, B^T y = c_B and closed form"

    # ---- Basis matrix in the presentation order: rows as in the standard form,
    # basic columns in the order g_1..g_T, s_1..s_T, c_k, then the slacks.
    ordered_cols = ([model.idx("g", t) for t in range(1, T + 1)] +
                    [model.idx("s", t) for t in range(1, T + 1)] + [j_extra] +
                    sorted(j for j in basis_cols if j >= n_struct))
    assert sorted(ordered_cols) == sorted(basis_cols)
    B_ordered = [[A[i][j] for j in ordered_cols] for i in range(m)]
    det_B = exact_det(B_ordered)
    # determinant of the 7x7 block H = [[L, -eta_c e1], [e_6^T, 0]]
    # (rows dynamics[1..T], terminal; columns s_1..s_T, c_k)
    h_rows = list(range(T, 2 * T + 1))
    h_cols = [model.idx("s", t) for t in range(1, T + 1)] + [j_extra]
    det_H = exact_det([[A[i][j] for j in h_cols] for i in h_rows])

    # ---- Simplex multipliers: B^T y = c_B, c_B^T B^-1 (explicit inverse), closed form
    Binv_cols = [exact_solve(Bmat, [F(int(r == k)) for r in range(m)]) for k in range(m)]   # B^-1 e_k
    y_inverse = [sum(c_B[i] * Binv_cols[k][i] for i in range(m)) for k in range(m)]
    y_closed = [F(0)] * m
    for t in range(1, T + 1):
        y_closed[t - 1] = p[t - 1]                         # lambda_t = p_t
        y_closed[T + t - 1] = -p[k - 1] / eta_c            # mu_t = -p_k / eta_c
    y_closed[2 * T] = p[k - 1] / eta_c                     # nu = p_k / eta_c
    multipliers_agree = (y == y_inverse == y_closed)
    assert multipliers_agree, "simplex multipliers disagree"

    nonbasic = [j for j in range(n) if j not in basis_cols]
    dual_feasible = all(rc_tableau[j] >= 0 for j in nonbasic)

    report = {
        "m_rows": m, "n_columns": n,
        "natural_basic_count": len(natural),
        "basic_variables": [col_names[j] for j in basis_cols],
        "basis_row_of": {col_names[j]: row_names[i] for i, j in enumerate(basis_cols)},
        "terminal_row_canonical_ok": terminal_row_ok,
        "degenerate_pivot": {
            "row": row_names[term], "entering": col_names[j_extra],
            "pivot_element": fmt(piv_el), "rhs_of_row": "0",
            "rhs_unchanged": rhs_unchanged, "row_operations": extra_ops,
        },
        "basis_rank_exact": rank,
        "basis_column_order": [col_names[j] for j in ordered_cols],
        "basis_matrix": [[fmt(v) for v in row] for row in B_ordered],
        "basis_determinant_exact": fmt(det_B),
        "H_block_determinant_exact": fmt(det_H),
        "multipliers_three_way_agree": multipliers_agree,
        "basis_cond_numpy": float(np.linalg.cond(Bf)),
        "basis_rank_numpy": int(np.linalg.matrix_rank(Bf)),
        "x_B_nonnegative": feasible,
        "is_grid_only_schedule": grid_only,
        "initial_objective": fmt(tab.z), "initial_objective_float": float(tab.z),
        "simplex_multipliers": {row_names[i]: fmt(y[i]) for i in range(m)},
        "reduced_costs_nonbasic": {col_names[j]: fmt(rc_tableau[j]) for j in nonbasic},
        "reduced_costs_nonbasic_float": {col_names[j]: float(rc_tableau[j]) for j in nonbasic},
        "reduced_costs_three_way_agree": rc_agree,
        "primal_feasible": feasible,
        "dual_feasible": dual_feasible,
        "stage1_pivots": stage1_ops,
    }
    return tab, {"report": report, "snapshots": snapshots, "exact": exact}


# --------------------------------------------------------------------------
# Primal simplex with Bland's rule
# --------------------------------------------------------------------------
# [snippet:bland_entering]
def bland_entering(tab: Tableau) -> int | None:
    for j in range(tab.n):                      # smallest index first
        if j not in tab.basis and tab.cost[j] < 0:
            return j
    return None
# [/snippet]


def bland_leaving(tab: Tableau, j: int):
    ratios = []
    for i in range(tab.m):
        a = tab.A[i][j]
        if a > 0:
            ratios.append((tab.b[i] / a, tab.basis[i], i, a))
    if not ratios:
        return None, []
    best = min(r[0] for r in ratios)
    ties = [r for r in ratios if r[0] == best]
    leave = min(ties, key=lambda r: r[1])       # smallest basic-variable index
    return leave, ratios


def primal_simplex(tab: Tableau, max_iter: int = 500):
    iterations = []
    for it in range(1, max_iter + 1):
        j = bland_entering(tab)
        if j is None:
            return iterations, "optimal"
        leave, ratios = bland_leaving(tab, j)
        if leave is None:
            return iterations, "unbounded"
        theta, leaving_var, r, a = leave
        z_before = tab.z
        rec = {
            "iteration": it,
            "basis_before": [tab.col_names[k] for k in tab.basis],
            "entering": tab.col_names[j],
            "entering_reduced_cost": fmt(tab.cost[j]),
            "entering_reduced_cost_float": float(tab.cost[j]),
            "negative_reduced_costs": {tab.col_names[k]: float(tab.cost[k]) for k in range(tab.n)
                                       if k not in tab.basis and tab.cost[k] < 0},
            "ratio_test": [{"row": tab.row_names[i], "basic": tab.col_names[bv],
                            "a": fmt(aa), "rhs": fmt(tab.b[i]), "ratio": fmt(q),
                            "ratio_float": float(q)} for q, bv, i, aa in ratios],
            "theta": fmt(theta), "theta_float": float(theta),
            "degenerate": theta == 0,
            "leaving": tab.col_names[leaving_var],
            "pivot_row": tab.row_names[r], "pivot_row_index": r,
            "pivot_element": fmt(a),
            "z_before": float(z_before),
        }
        rec["row_operations"] = tab.pivot(r, j)
        rec["z_after"] = float(tab.z)
        rec["z_after_exact"] = fmt(tab.z)
        assert tab.z <= z_before, "objective must not increase"
        assert all(v >= 0 for v in tab.b), "primal feasibility lost"
        rec["tableau_after"] = tab.snapshot()
        iterations.append(rec)
    raise RuntimeError("iteration limit reached")


# --------------------------------------------------------------------------
# Driver
# --------------------------------------------------------------------------
def run_six_hour_demo(model: LPModel, out_path: Path | None = None) -> dict:
    A, b, c, col_names, row_names = standard_form(model)
    tab, init = initial_basis(model, A, b, c, col_names, row_names)
    iterations, status = primal_simplex(tab)
    assert status == "optimal", status

    x = tab.solution()
    z_exact = tab.z
    # Cross-check against HiGHS on the identical LP
    res = linprog(model.c, A_ub=model.A_ub, b_ub=model.b_ub, A_eq=model.A_eq,
                  b_eq=model.b_eq, bounds=model.bounds, method="highs-ds")
    assert res.status == 0
    agree = abs(float(z_exact) - res.fun) <= 1e-7 * max(1.0, abs(res.fun))
    assert agree, (float(z_exact), res.fun)

    # Optimal simplex multipliers from the final basis (one optimal dual)
    m = len(A)
    basis_cols = list(tab.basis)
    Bmat = [[A[i][j] for j in basis_cols] for i in range(m)]
    y = exact_solve([[Bmat[i][k] for i in range(m)] for k in range(m)], [c[j] for j in basis_cols])
    highs_duals = list(res.eqlin.marginals) + list(res.ineqlin.marginals)
    dual_diff = max(abs(float(y[i]) - highs_duals[i]) for i in range(m))

    n_struct = 5 * model.T
    out = {
        "instance": {"T": model.T, "source_periods": model.data.get("source_t", model.data["t"]).tolist(),
                     "clock": model.data["clock"].tolist()},
        "standard_form": {"rows": row_names, "columns": col_names,
                          "m": len(A), "n": len(c), "n_structural": n_struct},
        "initial_basis": init["report"],
        "initial_tableaux": init["snapshots"],
        "pivot_rule": "Bland (smallest-index entering; smallest-index leaving among min-ratio ties)",
        "iterations": iterations,
        "n_iterations": len(iterations),
        "n_degenerate_iterations": sum(1 for r in iterations if r["degenerate"]),
        "status": status,
        "optimal_objective_exact": fmt(z_exact),
        "optimal_objective": float(z_exact),
        "highs_objective": float(res.fun),
        "objective_agrees_with_highs": agree,
        "optimal_solution": {col_names[j]: float(x[j]) for j in range(n_struct)},
        "optimal_solution_exact": {col_names[j]: fmt(x[j]) for j in range(n_struct) if x[j] != 0},
        "final_reduced_costs": {col_names[j]: float(tab.cost[j]) for j in range(len(c)) if j not in basis_cols},
        "final_simplex_multipliers": {row_names[i]: float(y[i]) for i in range(m)},
        "max_abs_diff_multipliers_vs_highs": dual_diff,
    }
    if out_path is not None:
        out_path = Path(out_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(out, indent=1, ensure_ascii=False))
        (out_path.parent / "simplex_initial_exact.json").write_text(
            json.dumps(init["exact"], ensure_ascii=False))
    return out


if __name__ == "__main__":
    from .data import build_6h
    from .model import build_model
    r = run_six_hour_demo(build_model(build_6h()), ROOT / "results" / "simplex_iterations.json")
    ib = r["initial_basis"]
    print("rows x cols:", ib["m_rows"], "x", ib["n_columns"], "| rank:", ib["basis_rank_exact"],
          "| cond:", f'{ib["basis_cond_numpy"]:.1f}', "| feasible:", ib["x_B_nonnegative"],
          "| grid-only:", ib["is_grid_only_schedule"], "| dual feasible:", ib["dual_feasible"])
    print("degenerate pivot:", ib["degenerate_pivot"]["entering"], "on", ib["degenerate_pivot"]["row"],
          "pivot el", ib["degenerate_pivot"]["pivot_element"])
    print("initial z:", ib["initial_objective"], "=", ib["initial_objective_float"])
    print("reduced costs:", {k: v for k, v in ib["reduced_costs_nonbasic"].items()})
    for it in r["iterations"]:
        print(f'it {it["iteration"]:2d}: in {it["entering"]:6s} (rc {it["entering_reduced_cost_float"]:+.4f})'
              f' out {it["leaving"]:16s} theta {it["theta_float"]:.4f} z {it["z_after"]:.6f}')
    print("optimal z:", r["optimal_objective_exact"], r["optimal_objective"], "HiGHS:", r["highs_objective"],
          "| multipliers diff vs HiGHS:", r["max_abs_diff_multipliers_vs_highs"])
