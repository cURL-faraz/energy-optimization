"""Extension: the six-hour model with surplus solar sold to the grid.

A separate scenario. The original model (model.py), its data and its results are
not modified: this module copies the original matrices and changes only

    new variable     e_t >= 0                      solar exported in hour t
    solar row        r_t <= A_t   becomes   r_t + e_t = A_t
    objective        min sum_t (p_buy_t g_t - p_sell_t e_t)

Energy balance, battery dynamics, terminal condition and the battery limits are
the original rows. Everything stays continuous and linear, so this is still an LP.
"""
from __future__ import annotations

import json
from dataclasses import replace

import numpy as np
import pandas as pd

from .analysis import _check, simultaneous_charge_discharge, validate
from .data import DATA_DIR, ROOT
from .model import LPModel, build_model
from .solve import SolveResult, solve

RESULTS_DIR = ROOT / "results"
PRESENTATION_FILE = ROOT / "presentation" / "js" / "data" / "solar_export.js"

# ILLUSTRATIVE ASSUMPTION, not a market tariff: the building is paid 80 % of the
# purchase price of the same hour, rounded to 0.001 EUR/kWh.
SELL_TO_BUY_RATIO = 0.80
SENSITIVITY_RATIOS = (0.50, 0.60, 0.70, 0.80, 0.90)


def selling_price(df: pd.DataFrame, ratio: float = SELL_TO_BUY_RATIO) -> np.ndarray:
    return np.round(ratio * df["price_EUR_per_kWh"].to_numpy(float), 3)


def build_export_model(data: pd.DataFrame, p_sell: np.ndarray) -> LPModel:
    """x = [g | r | c | d | s | e]; the first five blocks are the original ones."""
    base = build_model(data)
    T, n = base.T, 5 * base.T
    p_sell = np.asarray(p_sell, float)
    assert p_sell.shape == (T,)

    # objective: the export revenue enters with a minus sign
    c = np.concatenate([base.c, -p_sell])
    # new equality rows: r_t + e_t = A_t
    alloc = np.zeros((T, n + T))
    for t in range(1, T + 1):
        alloc[t - 1, base.idx("r", t)] = 1.0
        alloc[t - 1, n + t - 1] = 1.0
    A_eq = np.vstack([np.hstack([base.A_eq, np.zeros((base.A_eq.shape[0], T))]), alloc])
    b_eq = np.concatenate([base.b_eq, data["solar_available_kWh"].to_numpy(float)])
    # the original rows r_t <= A_t are dropped; the battery limits are kept
    keep = [i for i, name in enumerate(base.ub_names) if not name.startswith("solar_cap")]
    A_ub = np.hstack([base.A_ub[keep], np.zeros((len(keep), T))])

    return replace(base, c=c, A_eq=A_eq, b_eq=b_eq, A_ub=A_ub, b_ub=base.b_ub[keep],
                   bounds=[(0, None)] * (n + T),
                   var_names=base.var_names + [f"e_{t}" for t in range(1, T + 1)],
                   eq_names=base.eq_names + [f"solar_alloc[{t}]" for t in range(1, T + 1)],
                   ub_names=[base.ub_names[i] for i in keep])


def validate_export(model: LPModel, result: SolveResult, tol: float = 1e-6) -> dict:
    """All checks of the original model plus the solar allocation and e_t >= 0."""
    res = validate(model, result, tol)
    T = model.T
    r, e = model.split(result.x)["r"], result.x[5 * T:]
    A = model.data["solar_available_kWh"].to_numpy(float)
    res["solar_allocation"] = float(np.max(np.abs(r + e - A)))
    _check(res["solar_allocation"] <= tol, "r_t + e_t = A_t violated")
    res["export_nonnegativity"] = float(max(0.0, -np.min(e)))
    _check(res["export_nonnegativity"] <= tol, "negative export")
    return res


def export_schedule(model: LPModel, result: SolveResult, p_sell: np.ndarray) -> pd.DataFrame:
    v, df = model.split(result.x), model.data
    e = result.x[5 * model.T:]
    p_buy = df["price_EUR_per_kWh"].to_numpy(float)
    out = pd.DataFrame({
        "t": df["t"], "clock": df["clock"], "price_buy": p_buy, "price_sell": p_sell,
        "solar_avail": df["solar_available_kWh"], "demand": df["demand_kWh"],
        "g": v["g"], "r": v["r"], "c": v["c"], "d": v["d"], "s": v["s"], "e": e,
        "purchase_cost": p_buy * v["g"], "export_revenue": p_sell * e,
        "net_cost": p_buy * v["g"] - p_sell * e,
    })
    num = out.select_dtypes("float").columns
    out[num] = out[num].round(9) + 0.0
    return out


def comparison(z_original: float, z_export: float) -> dict:
    saving = z_original - z_export
    return {"z_original": z_original, "z_export": z_export, "saving": saving,
            "saving_percent": 100.0 * saving / z_original}


def run_solar_export(df6: pd.DataFrame, original: SolveResult) -> dict:
    """Solve, validate, compare with the original six-hour optimum and write files."""
    p_sell = selling_price(df6)
    model = build_export_model(df6, p_sell)
    ds, ipm = solve(model, "highs-ds"), solve(model, "highs-ipm")
    _check(abs(ds.objective - ipm.objective) <= 1e-6, "highs-ds and highs-ipm disagree")
    residuals = validate_export(model, ds)
    sched = export_schedule(model, ds, p_sell)
    _check(abs(sched["net_cost"].sum() - ds.objective) <= 1e-6, "hourly net costs != objective")

    T = model.T
    orig = build_model(df6)
    r_orig = orig.split(original.x)["r"]
    A = df6["solar_available_kWh"].to_numpy(float)

    sensitivity = []
    for ratio in SENSITIVITY_RATIOS:
        ps = selling_price(df6, ratio)
        m = build_export_model(df6, ps)
        res = solve(m, "highs-ds")
        validate_export(m, res)
        sensitivity.append({"ratio": ratio, "exported": float(res.x[5 * T:].sum()),
                            **comparison(original.objective, res.objective)})

    def tidy(o):
        if isinstance(o, dict):
            return {k: tidy(x) for k, x in o.items()}
        if isinstance(o, (list, tuple, np.ndarray)):
            return [tidy(x) for x in o]
        if isinstance(o, (float, np.floating)):
            return round(float(o), 9) + 0.0
        return int(o) if isinstance(o, np.integer) else o

    payload = tidy({
        "scenario": "six-hour model with solar export (illustrative selling price)",
        "sell_to_buy_ratio": SELL_TO_BUY_RATIO,
        "comparison": comparison(original.objective, ds.objective),
        "objective_ipm": ipm.objective,
        "purchase_cost": sched["purchase_cost"].sum(),
        "export_revenue": sched["export_revenue"].sum(),
        "exported_total": sched["e"].sum(),
        "original_unused_solar": float((A - r_orig).sum()),
        # -alpha_t of the original model: the value of solar inside the building
        "original_solar_value": -original.ub_duals[:T],
        "simultaneous_import_export": [int(t) for t, g, e in zip(sched["t"], sched["g"], sched["e"])
                                       if min(g, e) > 1e-6],
        "simultaneous_charge_discharge": simultaneous_charge_discharge(model, ds),
        "validation_max_residuals": residuals,
        "sensitivity": sensitivity,
        "hourly": sched.to_dict(orient="list"),
    })

    df6.assign(selling_price_EUR_per_kWh=p_sell).to_csv(DATA_DIR / "energy_data_6h_export.csv", index=False)
    sched.to_csv(RESULTS_DIR / "optimal_schedule_6h_export.csv", index=False)
    text = json.dumps(payload, indent=1)
    (RESULTS_DIR / "solar_export_6h.json").write_text(text)
    PRESENTATION_FILE.write_text("// Generated by run_all.py -- do not edit by hand.\n"
                                 f"window.SOLAR_EXPORT = {text};\n")
    return payload
