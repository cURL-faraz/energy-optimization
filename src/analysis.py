"""Post-processing: hourly schedule, validation, baselines, binding constraints.

Every check here is recomputed from the model data and the solver's x / duals;
nothing is hardcoded.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .model import UB_BLOCKS, LPModel
from .solve import SolveResult


def _ub_dual_blocks(model: LPModel, result: SolveResult) -> dict[str, np.ndarray]:
    T = model.T
    return {name: result.ub_duals[k * T:(k + 1) * T] for k, name in enumerate(UB_BLOCKS)}


def schedule_table(model: LPModel, result: SolveResult) -> pd.DataFrame:
    """One row per hour with data, decisions and dual values."""
    T, df = model.T, model.data
    v = model.split(result.x)
    ub = _ub_dual_blocks(model, result)
    out = pd.DataFrame({"t": np.arange(1, T + 1)})
    if "source_t" in df:
        out["source_t"] = df["source_t"].to_numpy()
    out["clock"] = df["clock"].to_numpy()
    out["demand"] = df["demand_kWh"].to_numpy()
    out["solar_avail"] = df["solar_available_kWh"].to_numpy()
    out["price"] = df["price_EUR_per_kWh"].to_numpy()
    for b in ("g", "r", "c", "d", "s"):
        out[b] = v[b]
    out["curtailment"] = out["solar_avail"] - out["r"]
    out["grid_cost"] = out["price"] * out["g"]
    out["lambda"] = result.eq_duals[0:T]          # energy balance
    out["mu"] = result.eq_duals[T:2 * T]          # battery dynamics
    out["alpha"] = ub["solar_cap"]
    out["beta"] = ub["soc_cap"]
    out["gamma"] = ub["charge_cap"]
    out["delta"] = ub["discharge_cap"]
    return out


def reduced_costs(model: LPModel, result: SolveResult) -> np.ndarray:
    """c_bar = c - A_eq^T y_eq - A_ub^T y_ub  (dual feasibility: c_bar >= 0)."""
    return model.c - model.A_eq.T @ result.eq_duals - model.A_ub.T @ result.ub_duals


def _check(cond: bool, msg: str) -> None:
    if not cond:
        raise AssertionError(msg)


def validate(model: LPModel, result: SolveResult, tol: float = 1e-6) -> dict:
    """Explicit primal, dual and complementary-slackness checks.

    Returns the maximum residual of each check; raises AssertionError on failure.
    """
    P, T, df = model.params, model.T, model.data
    D = df["demand_kWh"].to_numpy()
    A = df["solar_available_kWh"].to_numpy()
    x = result.x
    v = model.split(x)
    g, r, c, d, s = v["g"], v["r"], v["c"], v["d"], v["s"]
    res: dict[str, float] = {}

    _check(result.success, f"solver did not succeed: {result.message}")

    # [snippet:validation_balance]
    # (A) energy balance  g_t + r_t + d_t - c_t = D_t
    res["balance"] = float(np.max(np.abs(g + r + d - c - D)))
    _check(res["balance"] <= tol, f"energy balance violated by {res['balance']:.3e}")
    # [/snippet]

    # (C) dynamics  s_t = s_{t-1} + eta_c c_t - d_t / eta_d,   s_0 = S_0
    s_prev = np.concatenate([[P.S0], s[:-1]])
    res["dynamics"] = float(np.max(np.abs(s - s_prev - P.eta_c * c + d / P.eta_d)))
    _check(res["dynamics"] <= tol, f"battery dynamics violated by {res['dynamics']:.3e}")

    # (H) terminal  s_T = S_0
    res["terminal"] = float(abs(s[-1] - P.S0))
    _check(res["terminal"] <= tol, f"terminal SoC {s[-1]:.6f} != S0 {P.S0}")

    # (B), (D), (E), (F) upper limits and nonnegativity
    res["solar_cap"] = float(max(0.0, np.max(r - A)))
    res["soc_cap"] = float(max(0.0, np.max(s - P.B)))
    res["charge_cap"] = float(max(0.0, np.max(c - P.C_max)))
    res["discharge_cap"] = float(max(0.0, np.max(d - P.D_max)))
    res["nonnegativity"] = float(max(0.0, -np.min(x)))
    for k in ("solar_cap", "soc_cap", "charge_cap", "discharge_cap", "nonnegativity"):
        _check(res[k] <= tol, f"{k} violated by {res[k]:.3e}")

    # objective consistency  Z = c^T x
    res["objective"] = float(abs(result.objective - model.c @ x))
    _check(res["objective"] <= tol * max(1.0, abs(result.objective)), "objective != c @ x")

    # [snippet:validation_duality]
    # strong duality  b_eq^T y_eq + b_ub^T y_ub = c^T x
    dual_obj = dual_objective(model, result)
    res["duality_gap"] = float(abs(dual_obj - result.objective))
    _check(res["duality_gap"] <= 1e-6 * max(1.0, abs(result.objective)),
           f"primal {result.objective:.9f} != dual {dual_obj:.9f}")
    # [/snippet]

    # dual signs: multipliers of <= rows in a min problem are <= 0
    res["ub_dual_sign"] = float(max(0.0, np.max(result.ub_duals)))
    _check(res["ub_dual_sign"] <= tol, "a <= constraint has a positive dual")

    # complementary slackness on <= rows:  y_i (b_i - a_i x) = 0
    slack = model.b_ub - model.A_ub @ x
    res["cs_ub"] = float(np.max(np.abs(result.ub_duals * slack)))
    _check(res["cs_ub"] <= tol, f"CS on <= rows violated by {res['cs_ub']:.3e}")

    # dual feasibility and CS on x >= 0:  c_bar >= 0,  x_j c_bar_j = 0
    cbar = reduced_costs(model, result)
    res["reduced_cost_neg"] = float(max(0.0, -np.min(cbar)))
    _check(res["reduced_cost_neg"] <= tol, "negative reduced cost (dual infeasible)")
    res["cs_bounds"] = float(np.max(np.abs(x * cbar)))
    _check(res["cs_bounds"] <= tol, f"CS on x >= 0 violated by {res['cs_bounds']:.3e}")
    return res


def dual_objective(model: LPModel, result: SolveResult) -> float:
    """b_eq^T (lambda, mu, nu) + b_ub^T (alpha, beta, gamma, delta).

    No finite variable upper bounds exist (all limits are rows of A_ub), so no
    bound-marginal term is needed.
    """
    return float(model.b_eq @ result.eq_duals + model.b_ub @ result.ub_duals)


def simultaneous_charge_discharge(model: LPModel, result: SolveResult,
                                  tol: float = 1e-6) -> list[dict]:
    """Hours with c_t > 0 and d_t > 0 at the same time (reported, not removed)."""
    v = model.split(result.x)
    return [{"t": t + 1, "clock": model.data["clock"].iloc[t],
             "c": float(v["c"][t]), "d": float(v["d"][t])}
            for t in range(model.T) if min(v["c"][t], v["d"][t]) > tol]


def baselines(model: LPModel, optimal: SolveResult | None = None) -> dict:
    """(a) grid only, (b) solar self-consumption without battery, (c) LP optimum."""
    df = model.data
    D = df["demand_kWh"].to_numpy()
    A = df["solar_available_kWh"].to_numpy()
    p = df["price_EUR_per_kWh"].to_numpy()
    r_solar = np.minimum(A, D)
    g_solar = D - r_solar
    out = {
        "grid_only": {"cost": float(p @ D), "grid": D.tolist()},
        "solar_only": {"cost": float(p @ g_solar), "grid": g_solar.tolist()},
    }
    if optimal is not None:
        g_opt = model.split(optimal.x)["g"]
        out["optimal"] = {"cost": float(optimal.objective), "grid": g_opt.tolist()}
    return out


def binding_constraints(model: LPModel, result: SolveResult, tol: float = 1e-6) -> list[dict]:
    """<= rows that are active (zero slack), with their dual values."""
    slack = model.b_ub - model.A_ub @ result.x
    return [{"name": model.ub_names[i], "slack": float(slack[i]),
             "dual": float(result.ub_duals[i]),
             "nonzero_dual": bool(abs(result.ub_duals[i]) > tol)}
            for i in range(len(slack)) if abs(slack[i]) <= tol]
