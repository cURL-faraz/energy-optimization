"""Six-hour exact tableau simplex (src/simplex.py): basis, reduced costs, Bland run, optimum."""
from fractions import Fraction

import pytest
from scipy.optimize import linprog

from src.data import build_6h
from src.model import build_model
from src.simplex import run_six_hour_demo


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
