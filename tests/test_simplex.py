"""Six-hour exact tableau simplex (src/simplex.py): basis, reduced costs, Bland run, optimum."""
from fractions import Fraction

import pytest
from scipy.optimize import linprog

from src.data import build_6h
from src.model import build_model
from src.simplex import exact_det, exact_rank, run_six_hour_demo


@pytest.fixture(scope="module")
def model6():
    return build_model(build_6h())


@pytest.fixture(scope="module")
def demo(model6):
    return run_six_hour_demo(model6)          # no file output


def test_initial_basis_rank_and_feasibility(demo, model6):
    ib = demo["initial_basis"]
    m = 6 * model6.T + 1                          # 2T+1 equalities + 4T capacity rows
    assert ib["m_rows"] == m and ib["n_columns"] == 9 * model6.T
    assert len(ib["basic_variables"]) == m == len(set(ib["basic_variables"]))
    assert ib["basis_rank_exact"] == m and ib["basis_rank_numpy"] == m
    assert ib["x_B_nonnegative"] and ib["primal_feasible"]
    assert ib["is_grid_only_schedule"]
    dp = ib["degenerate_pivot"]
    assert dp["row"] == "terminal" and dp["rhs_of_row"] == "0" and dp["rhs_unchanged"]
    assert Fraction(dp["pivot_element"]) != 0


def test_reduced_costs_three_way_agreement(demo, model6):
    ib = demo["initial_basis"]
    assert ib["reduced_costs_three_way_agree"]
    # independent spot-check of the closed form with c_1 basic
    p = [Fraction(str(v)) for v in model6.data["price_EUR_per_kWh"]]
    eta = Fraction("0.95") * Fraction("0.95")
    rc = {k: Fraction(v) for k, v in ib["reduced_costs_nonbasic"].items()}
    for t in range(1, model6.T + 1):
        assert rc[f"r_{t}"] == -p[t - 1]
        assert rc[f"d_{t}"] == -p[t - 1] + p[0] / eta
        if t > 1:
            assert rc[f"c_{t}"] == p[t - 1] - p[0]
    assert not ib["dual_feasible"]                # r_t has c̄ = -p_t < 0


def test_bland_terminates_at_optimum(demo):
    assert demo["status"] == "optimal"
    assert demo["n_iterations"] == len(demo["iterations"]) > 0
    assert all(v >= -1e-12 for v in demo["final_reduced_costs"].values())
    z = [it["z_after"] for it in demo["iterations"]]
    assert all(b <= a + 1e-12 for a, b in zip(z, z[1:]))   # never increases


def test_exact_optimum_equals_highs(demo, model6):
    res = linprog(model6.c, A_ub=model6.A_ub, b_ub=model6.b_ub, A_eq=model6.A_eq,
                  b_eq=model6.b_eq, bounds=model6.bounds, method="highs-ds")
    assert res.status == 0
    z_exact = Fraction(demo["optimal_objective_exact"])
    assert abs(float(z_exact) - res.fun) <= 1e-9 * max(1.0, abs(res.fun))
    assert demo["objective_agrees_with_highs"]


def test_invertibility_proof_steps(demo):
    """The row operations and claims shown on the slide "Why this basis is invertible"."""
    ib = demo["initial_basis"]
    B = [[Fraction(v) for v in row] for row in ib["basis_matrix"]]
    n, eta = 37, Fraction(19, 20)
    # rows: balance 0-5, dynamics 6-11, terminal 12, solar 13-18, capacity 19-24, charge 25-30, discharge 31-36
    # columns: g 0-5, s 6-11, c_1 12, slacks 13-36
    def add(a, b, k):
        return [x + k * y for x, y in zip(a, b)]

    def unit(j, v=1):
        return [Fraction(v) if i == j else Fraction(0) for i in range(n)]

    def term_minus_dynamics(first):
        row = B[12]
        for i in range(first, 7):
            row = add(row, B[5 + i], -1)
        return row

    P = term_minus_dynamics(1)
    assert P == unit(12, eta)
    M = [row[:] for row in B]
    M[0], M[25] = add(M[0], P, 1 / eta), add(M[25], P, -1 / eta)
    for t in range(1, 7):
        U = term_minus_dynamics(t + 1)
        assert U == unit(5 + t)
        M[18 + t] = add(M[18 + t], U, -1)
    for i in range(n):                                   # block diagonal: I, H, I
        for j in range(n):
            if not (6 <= i < 13 and 6 <= j < 13):
                assert M[i][j] == (i == j)
    H = [row[6:13] for row in B[6:13]]
    L = [row[:6] for row in H[:6]]
    assert exact_det(L) == 1
    assert exact_det(H) == exact_det(M) == exact_det(B) == eta


def test_basis_alternatives_for_c1(model6):
    """Any c_j or d_j can be the seventh battery column; r_t cannot."""
    from src.simplex import standard_form
    A, _, _, cols, _ = standard_form(model6)
    fixed = [j for j, c in enumerate(cols) if c[0] in "gsσ"]
    assert len(fixed) == 36
    for j, name in enumerate(cols):
        if name[0] in "cdr":
            rank = exact_rank([[row[k] for k in fixed + [j]] for row in A])
            assert rank == (36 if name[0] == "r" else 37), name


def test_basic_solution_and_dual_derivation(demo, model6):
    """Slide 13: x_B from the equations, w from one equation per basic column, z_j - c_j."""
    from src.simplex import standard_form
    A, b, c, cols, rows = standard_form(model6)
    T, eta = model6.T, Fraction(19, 20)
    p = [Fraction(str(v)) for v in model6.data["price_EUR_per_kWh"]]
    P = model6.params
    S0 = Fraction(str(P.S0))

    # step 1: basic variables found by substitution, nonbasic variables = 0
    x = dict.fromkeys(cols, Fraction(0))
    for t in range(1, T + 1):
        x[f"g_{t}"] = Fraction(str(model6.data["demand_kWh"].iloc[t - 1]))
        x[f"s_{t}"] = S0
        x[f"σsolar[{t}]"] = Fraction(str(model6.data["solar_available_kWh"].iloc[t - 1]))
        x[f"σsoc[{t}]"] = Fraction(str(P.B)) - S0
        x[f"σcharge[{t}]"] = Fraction(str(P.C_max))
        x[f"σdischarge[{t}]"] = Fraction(str(P.D_max))
    assert all(sum(a * x[n] for a, n in zip(row, cols)) == rhs for row, rhs in zip(A, b))
    assert min(x.values()) >= 0

    # steps 2-4: w has zeros on the limit rows and satisfies w'A_j = c_j on every basic column
    w = p + [-p[0] / eta] * T + [p[0] / eta] + [Fraction(0)] * (4 * T)
    zc = {n: sum(wi * row[j] for wi, row in zip(w, A)) - c[j] for j, n in enumerate(cols)}
    basic = set(demo["initial_basis"]["basic_variables"])
    assert all(zc[n] == 0 for n in basic)

    # step 5: formulas for the nonbasic columns, and agreement with the tableau (opposite sign)
    for t in range(1, T + 1):
        assert zc[f"r_{t}"] == p[t - 1] > 0
        assert zc[f"c_{t}"] == p[0] - p[t - 1]
        assert zc[f"d_{t}"] == p[t - 1] - p[0] / (eta * eta)
    rc = demo["initial_basis"]["reduced_costs_nonbasic"]
    assert len(rc) == 17 and all(zc[n] == -Fraction(v) for n, v in rc.items())
