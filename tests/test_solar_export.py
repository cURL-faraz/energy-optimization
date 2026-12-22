"""Six-hour extension with solar export: feasibility, objective, and link to the original model."""
import numpy as np
import pytest

from src.data import build_6h
from src.model import build_model
from src.solar_export import build_export_model, export_schedule, selling_price, validate_export
from src.solve import solve


@pytest.fixture(scope="module")
def case():
    df = build_6h()
    ps = selling_price(df)
    m = build_export_model(df, ps)
    return df, ps, m, solve(m)


def test_unchanged_rows_are_the_original_rows(case):
    df, _, m, _ = case
    base, n = build_model(df), 30
    assert np.array_equal(m.A_eq[:13, :n], base.A_eq) and np.array_equal(m.b_eq[:13], base.b_eq)
    assert np.array_equal(m.A_ub[:, :n], base.A_ub[6:]) and np.array_equal(m.b_ub, base.b_ub[6:])
    assert not m.A_eq[:13, n:].any() and not m.A_ub[:, n:].any()


def test_feasible_and_objective_consistent(case):
    df, ps, m, res = case
    validate_export(m, res)
    e, r = res.x[30:], m.split(res.x)["r"]
    assert (e >= -1e-9).all()
    assert np.allclose(r + e, df["solar_available_kWh"])
    assert export_schedule(m, res, ps)["net_cost"].sum() == pytest.approx(res.objective)
    assert solve(m, "highs-ipm").objective == pytest.approx(res.objective)


def test_zero_selling_price_recovers_original_optimum(case):
    df = case[0]
    z0 = solve(build_model(df)).objective
    assert solve(build_export_model(df, np.zeros(6))).objective == pytest.approx(z0)
    assert case[3].objective <= z0 + 1e-9


def test_no_simultaneous_import_and_export_when_selling_is_cheaper(case):
    df, ps, m, res = case
    assert (ps < df["price_EUR_per_kWh"]).all()
    assert (np.minimum(m.split(res.x)["g"], res.x[30:]) <= 1e-7).all()
