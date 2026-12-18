"""Numerical solution of the LP with SciPy's HiGHS interface.

The production solver is HiGHS dual revised simplex (`highs-ds`); the HiGHS
interior-point method (`highs-ipm`) is used only as an independent cross-check.
HiGHS manages its own initial basis; the hand-made tableau simplex in
simplex.py is a separate educational exercise on the six-hour sub-model.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from scipy.optimize import OptimizeResult, linprog

from .model import LPModel


@dataclass
class SolveResult:
    method: str
    status: int
    message: str
    objective: float          # Z* = c^T x*
    x: np.ndarray             # x* = [g | r | c | d | s]
    nit: int                  # solver iterations
    eq_duals: np.ndarray      # lambda_t, mu_t, nu   (one per row of A_eq)
    ub_duals: np.ndarray      # alpha_t, beta_t, gamma_t, delta_t  (<= 0)
    lower_marginals: np.ndarray  # reduced costs of x >= 0
    raw: OptimizeResult = field(repr=False)

    @property
    def success(self) -> bool:
        return self.status == 0


def solve(model: LPModel, method: str = "highs-ds") -> SolveResult:
    # [snippet:solver_call]
    res = linprog(
        c=model.c,                       # objective  min sum_t p_t g_t
        A_ub=model.A_ub, b_ub=model.b_ub,  # r_t <= A_t, s_t <= B, c_t <= C_max, d_t <= D_max
        A_eq=model.A_eq, b_eq=model.b_eq,  # balance, battery dynamics, terminal s_T = S_0
        bounds=model.bounds,             # g, r, c, d, s >= 0
        method=method,                   # "highs-ds" (dual simplex) or "highs-ipm"
    )
    if res.status != 0:
        raise RuntimeError(f"{method} failed: {res.message}")
    # [/snippet]
    # Dual values: SciPy marginals = d(objective)/d(b), i.e. the LP duals
    # in the same orientation as the primal (no sign flip needed).
    return SolveResult(
        method=method, status=res.status, message=res.message,
        objective=float(res.fun), x=np.asarray(res.x),
        nit=int(res.nit),
        eq_duals=np.asarray(res.eqlin.marginals),
        ub_duals=np.asarray(res.ineqlin.marginals),
        lower_marginals=np.asarray(res.lower.marginals),
        raw=res,
    )
