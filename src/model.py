"""LP matrices for the energy-management model (docs/mathematical_model.md).

    min  c^T x
    s.t. A_eq x  = b_eq      (energy balance, battery dynamics, terminal state)
         A_ub x <= b_ub      (solar, battery-capacity, charge and discharge limits)
         x >= 0              (bounds)

Decision vector layout (length 5T), blocks of T entries each:

    x = [ g_1..g_T | r_1..r_T | c_1..c_T | d_1..d_T | s_1..s_T ]

This module is the ONLY place where the matrices are built. The HiGHS solve
(solve.py) and the exact tableau simplex (simplex.py) both use it, so the
numerical solver and the hand method work on the same LP.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from .data import PARAMS, SystemParameters

VAR_BLOCKS = ("g", "r", "c", "d", "s")
EQ_BLOCKS = ("balance", "dynamics", "terminal")          # T, T, 1 rows
UB_BLOCKS = ("solar_cap", "soc_cap", "charge_cap", "discharge_cap")  # T rows each


@dataclass
class LPModel:
    T: int
    c: np.ndarray
    A_eq: np.ndarray
    b_eq: np.ndarray
    A_ub: np.ndarray
    b_ub: np.ndarray
    bounds: list
    var_names: list[str]
    eq_names: list[str]
    ub_names: list[str]
    params: SystemParameters
    data: pd.DataFrame = field(repr=False)

    def idx(self, block: str, t: int) -> int:
        """Column of variable `block`_t (t is 1-based, as in the math)."""
        return VAR_BLOCKS.index(block) * self.T + (t - 1)

    # [snippet:extraction]
    def split(self, x: np.ndarray) -> dict[str, np.ndarray]:
        """Recover g, r, c, d, s (each length T) from the solution vector."""
        return {b: x[k * self.T:(k + 1) * self.T] for k, b in enumerate(VAR_BLOCKS)}
    # [/snippet]


def build_model(data: pd.DataFrame, params: SystemParameters = PARAMS) -> LPModel:
    T = len(data)
    D = data["demand_kWh"].to_numpy(float)
    A = data["solar_available_kWh"].to_numpy(float)
    p = data["price_EUR_per_kWh"].to_numpy(float)
    P = params
    n = 5 * T

    def col(block: str, t: int) -> int:          # t is 1-based
        return VAR_BLOCKS.index(block) * T + (t - 1)

    # [snippet:objective]
    # ---- Objective: min Z = sum_t p_t g_t  (only grid purchases cost money)
    c = np.zeros(n)
    c[0:T] = p
    # [/snippet]

    # ---- Equality constraints -------------------------------------------
    A_eq = np.zeros((2 * T + 1, n))
    b_eq = np.zeros(2 * T + 1)
    eq_names = []
    # [snippet:energy_balance]
    # (A) energy balance:  g_t + r_t + d_t - c_t = D_t
    for t in range(1, T + 1):
        i = t - 1
        A_eq[i, col("g", t)] = 1.0
        A_eq[i, col("r", t)] = 1.0
        A_eq[i, col("d", t)] = 1.0
        A_eq[i, col("c", t)] = -1.0
        b_eq[i] = D[t - 1]
        eq_names.append(f"balance[{t}]")
    # [/snippet]
    # (C) battery dynamics:  s_t - s_{t-1} - eta_c c_t + d_t / eta_d = 0
    #     for t = 1, s_0 = S_0 is a known number and moves to the RHS (G).
    for t in range(1, T + 1):
        i = T + t - 1
        A_eq[i, col("s", t)] = 1.0
        if t > 1:
            A_eq[i, col("s", t - 1)] = -1.0
        A_eq[i, col("c", t)] = -P.eta_c
        A_eq[i, col("d", t)] = 1.0 / P.eta_d
        b_eq[i] = P.S0 if t == 1 else 0.0
        eq_names.append(f"dynamics[{t}]")
    # (H) terminal condition:  s_T = S_0
    A_eq[2 * T, col("s", T)] = 1.0
    b_eq[2 * T] = P.S0
    eq_names.append("terminal")

    # ---- Inequality constraints (upper limits) ----------------------------
    A_ub = np.zeros((4 * T, n))
    b_ub = np.zeros(4 * T)
    ub_names = []
    limits = [("solar_cap", "r", A),                 # (B) r_t <= A_t
              ("soc_cap", "s", np.full(T, P.B)),     # (D) s_t <= B
              ("charge_cap", "c", np.full(T, P.C_max)),     # (E) c_t <= C_max
              ("discharge_cap", "d", np.full(T, P.D_max))]  # (F) d_t <= D_max
    for k, (name, var, rhs) in enumerate(limits):
        for t in range(1, T + 1):
            i = k * T + t - 1
            A_ub[i, col(var, t)] = 1.0
            b_ub[i] = rhs[t - 1]
            ub_names.append(f"{name}[{t}]")

    # ---- Nonnegativity: every variable in [0, +inf)
    bounds = [(0, None)] * n
    var_names = [f"{b}_{t}" for b in VAR_BLOCKS for t in range(1, T + 1)]
    return LPModel(T, c, A_eq, b_eq, A_ub, b_ub, bounds, var_names,
                   eq_names, ub_names, P, data.reset_index(drop=True))
