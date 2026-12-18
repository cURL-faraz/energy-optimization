import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.analysis import baselines, dual_objective, reduced_costs, validate  # noqa: E402
from src.data import PARAMS, build_24h, build_6h  # noqa: E402
from src.model import build_model  # noqa: E402
from src.solve import solve  # noqa: E402


@pytest.fixture(scope="module")
def tiny():
    df = pd.DataFrame({"t": [1, 2], "clock": ["a", "b"], "demand_kWh": [3.0, 4.0],
                       "solar_available_kWh": [1.0, 0.0],
                       "price_EUR_per_kWh": [0.1, 0.3]})
    return build_model(df)


@pytest.fixture(scope="module")
def m24():
    return build_model(build_24h())


@pytest.fixture(scope="module")
def m6():
    return build_model(build_6h())


def test_tiny_shapes_and_rows(tiny):
    T, P = 2, PARAMS
    assert tiny.A_eq.shape == (2 * T + 1, 5 * T)
    assert tiny.A_ub.shape == (4 * T, 5 * T)
    assert tiny.eq_names == ["balance[1]", "balance[2]", "dynamics[1]", "dynamics[2]", "terminal"]
    # balance[2]: g_2 + r_2 + d_2 - c_2 = D_2
    row = tiny.A_eq[1]
    assert row[tiny.idx("g", 2)] == 1 and row[tiny.idx("r", 2)] == 1
    assert row[tiny.idx("d", 2)] == 1 and row[tiny.idx("c", 2)] == -1
    assert tiny.b_eq[1] == 4.0
    # dynamics[2]: s_2 - s_1 - eta_c c_2 + d_2/eta_d = 0
    row = tiny.A_eq[T + 1]
    assert row[tiny.idx("s", 2)] == 1 and row[tiny.idx("s", 1)] == -1
    assert row[tiny.idx("c", 2)] == -P.eta_c
    assert row[tiny.idx("d", 2)] == pytest.approx(1 / P.eta_d)
    assert tiny.b_eq[T] == P.S0 and tiny.b_eq[T + 1] == 0
    # terminal: s_T = S0
    assert tiny.A_eq[2 * T, tiny.idx("s", T)] == 1 and tiny.b_eq[2 * T] == P.S0
    # objective only on g
    assert np.allclose(tiny.c, [0.1, 0.3] + [0] * 8)


def test_grid_only_schedule_is_feasible(m24):
    D = m24.data["demand_kWh"].to_numpy()
    x = np.zeros(5 * m24.T)
    x[:m24.T] = D                               # g = D
    x[4 * m24.T:] = PARAMS.S0                   # s_t = S0
    assert np.allclose(m24.A_eq @ x, m24.b_eq)
    assert np.all(m24.A_ub @ x <= m24.b_ub + 1e-12)


@pytest.mark.parametrize("name", ["m24", "m6"])
def test_validate_passes(name, request):
    model = request.getfixturevalue(name)
    for method in ("highs-ds", "highs-ipm"):
        res = solve(model, method)
        validate(model, res)
        assert dual_objective(model, res) == pytest.approx(res.objective, rel=1e-6)
        # SciPy's bound marginals equal our reduced costs c - A^T y
        assert np.allclose(reduced_costs(model, res), res.lower_marginals, atol=1e-7)


def test_ds_ipm_agree(m24):
    a, b = solve(m24, "highs-ds"), solve(m24, "highs-ipm")
    assert abs(a.objective - b.objective) <= 1e-6 * max(1, abs(a.objective))


@pytest.mark.parametrize("name", ["m24", "m6"])
def test_baseline_ordering(name, request):
    model = request.getfixturevalue(name)
    b = baselines(model, solve(model))
    assert b["optimal"]["cost"] <= b["solar_only"]["cost"] + 1e-9
    assert b["solar_only"]["cost"] <= b["grid_only"]["cost"] + 1e-9


def test_validate_catches_violation(m6):
    res = solve(m6)
    res.x = res.x.copy()
    res.x[m6.idx("g", 1)] += 0.5
    with pytest.raises(AssertionError):
        validate(m6, res)
