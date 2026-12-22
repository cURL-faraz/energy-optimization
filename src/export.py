"""Write CSV / JSON results, the presentation data file and static figures.

Output is deterministic (no timestamps) so re-running produces identical files.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.graph_objects as go

from .analysis import (binding_constraints, dual_objective, schedule_table,
                       simultaneous_charge_discharge)
from .model import LPModel
from .solve import SolveResult

ROOT = Path(__file__).resolve().parents[1]
RESULTS_DIR = ROOT / "results"
FIG_DIR = RESULTS_DIR / "figures"
PRESENTATION_DATA = ROOT / "presentation" / "js" / "data" / "results.js"
CODE_SNIPPETS_JS = ROOT / "presentation" / "js" / "data" / "code_snippets.js"
SNIPPET_SOURCES = ("src/model.py", "src/solve.py", "src/simplex.py", "src/analysis.py")


def _clean(obj):
    """Make numpy values JSON-serialisable and round away float noise."""
    if isinstance(obj, dict):
        return {k: _clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_clean(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return _clean(obj.tolist())
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        v = round(float(obj), 9)
        return 0.0 if v == 0 else v
    return obj


def _tidy(df):
    """Round to 9 decimals and turn -0.0 into 0.0 for readable CSV output."""
    num = df.select_dtypes("float").columns
    df[num] = df[num].round(9) + 0.0
    return df


def _named_duals(model: LPModel, res: SolveResult) -> dict:
    return {"equality": dict(zip(model.eq_names, res.eq_duals.tolist())),
            "inequality": dict(zip(model.ub_names, res.ub_duals.tolist()))}


def build_payload(model24: LPModel, ds24: SolveResult, ipm24: SolveResult,
                  model6: LPModel, ds6: SolveResult, validation24: dict,
                  validation6: dict, base24: dict, base6: dict) -> dict:
    sched24 = schedule_table(model24, ds24)
    sched6 = schedule_table(model6, ds6)
    return _clean({
        "params": model24.params.as_dict(),
        "units": {"energy": "kWh", "price": "EUR/kWh", "cost": "EUR"},
        "horizon_24h": {
            "objective": {"highs-ds": ds24.objective, "highs-ipm": ipm24.objective,
                          "abs_difference": abs(ds24.objective - ipm24.objective)},
            "iterations": {"highs-ds": ds24.nit, "highs-ipm": ipm24.nit},
            "dual_objective": dual_objective(model24, ds24),
            "validation_max_residuals": validation24,
            "baselines": base24,
            "simultaneous_charge_discharge": simultaneous_charge_discharge(model24, ds24),
            "duals": _named_duals(model24, ds24),
            "binding_constraints": binding_constraints(model24, ds24),
            "hourly": sched24.to_dict(orient="list"),
        },
        "horizon_6h": {
            "objective": ds6.objective,
            "iterations": ds6.nit,
            "dual_objective": dual_objective(model6, ds6),
            "validation_max_residuals": validation6,
            "baselines": base6,
            "simultaneous_charge_discharge": simultaneous_charge_discharge(model6, ds6),
            "duals": _named_duals(model6, ds6),
            "binding_constraints": binding_constraints(model6, ds6),
            "hourly": sched6.to_dict(orient="list"),
        },
    })


def write_figures(model: LPModel, result: SolveResult) -> list[Path]:
    FIG_DIR.mkdir(parents=True, exist_ok=True)
    s = schedule_table(model, result)
    x = s["clock"].str[:5]
    figs = {}

    f = go.Figure()
    for col, name in [("r", "Solar used"), ("d", "Battery discharge"), ("g", "Grid purchase")]:
        f.add_bar(x=x, y=s[col], name=name)
    f.add_bar(x=x, y=-s["c"], name="Battery charge")
    f.add_scatter(x=x, y=s["demand"], name="Demand", mode="lines+markers")
    f.update_layout(barmode="relative", title="Hourly energy balance",
                    yaxis_title="kWh")
    figs["energy_balance.html"] = f

    f = go.Figure(go.Scatter(x=x, y=s["s"], mode="lines+markers", name="SoC"))
    f.add_hline(y=model.params.B, line_dash="dash", annotation_text="B")
    f.update_layout(title="Battery state of charge", yaxis_title="kWh")
    figs["state_of_charge.html"] = f

    f = go.Figure()
    f.add_bar(x=x, y=s["g"], name="Grid purchase (kWh)")
    f.add_scatter(x=x, y=s["price"], name="Price (EUR/kWh)", yaxis="y2",
                  mode="lines+markers")
    f.update_layout(title="Grid purchases vs price", yaxis_title="kWh",
                    yaxis2=dict(overlaying="y", side="right", title="EUR/kWh"))
    figs["prices_vs_grid.html"] = f

    f = go.Figure()
    for col, name in [("lambda", "lambda (balance)"), ("mu", "mu (dynamics)"),
                      ("price", "price p_t")]:
        f.add_scatter(x=x, y=s[col], name=name, mode="lines+markers")
    f.update_layout(title="Shadow prices", yaxis_title="EUR/kWh")
    figs["duals.html"] = f

    paths = []
    for name, fig in figs.items():
        p = FIG_DIR / name
        fig.write_html(p, include_plotlyjs="cdn")
        paths.append(p)
    return paths


def extract_snippets(sources=SNIPPET_SOURCES) -> dict:
    """Collect regions between `# [snippet:name]` and `# [/snippet]` comment markers.

    The presentation shows these excerpts verbatim, so the slides always display
    the code that actually ran. Common indentation is removed.
    """
    import re
    import textwrap
    start = re.compile(r"^\s*# \[snippet:([a-z0-9_]+)\]\s*$")
    end = re.compile(r"^\s*# \[/snippet\]\s*$")
    out: dict = {}
    for rel in sources:
        lines = (ROOT / rel).read_text().splitlines()
        name, first, buf = None, 0, []
        for k, line in enumerate(lines, start=1):
            if name is None:
                m = start.match(line)
                if m:
                    name, first, buf = m.group(1), k + 1, []
            elif end.match(line):
                if name in out:
                    raise ValueError(f"duplicate snippet {name!r}")
                out[name] = {"file": rel, "start_line": first, "end_line": k - 1,
                             "code": textwrap.dedent("\n".join(buf))}
                name = None
            else:
                buf.append(line)
        if name is not None:
            raise ValueError(f"unterminated snippet {name!r} in {rel}")
    return out


def write_code_snippets() -> dict:
    snippets = extract_snippets()
    CODE_SNIPPETS_JS.parent.mkdir(parents=True, exist_ok=True)
    CODE_SNIPPETS_JS.write_text(
        "// Generated by run_all.py from # [snippet:...] markers -- do not edit by hand.\n"
        f"window.CODE_SNIPPETS = {json.dumps(snippets, indent=1)};\n")
    return snippets


def export_all(model24: LPModel, ds24: SolveResult, ipm24: SolveResult,
               model6: LPModel, ds6: SolveResult, validation24: dict,
               validation6: dict, base24: dict, base6: dict,
               simplex6: dict) -> dict:
    RESULTS_DIR.mkdir(exist_ok=True)
    _tidy(schedule_table(model24, ds24)).to_csv(RESULTS_DIR / "optimal_schedule_24h.csv", index=False)
    _tidy(schedule_table(model6, ds6)).to_csv(RESULTS_DIR / "optimal_schedule_6h.csv", index=False)

    payload = build_payload(model24, ds24, ipm24, model6, ds6,
                            validation24, validation6, base24, base6)
    (RESULTS_DIR / "optimization_results.json").write_text(json.dumps(payload, indent=2))

    presentation = dict(payload)
    # The simplex result of THIS run (never a file left over from an earlier run).
    presentation["simplex"] = json.loads(json.dumps(simplex6, ensure_ascii=False))
    PRESENTATION_DATA.parent.mkdir(parents=True, exist_ok=True)
    PRESENTATION_DATA.write_text(
        "// Generated by run_all.py -- do not edit by hand.\n"
        f"window.RESULTS = {json.dumps(presentation, indent=1)};\n")

    write_code_snippets()
    write_figures(model24, ds24)
    return payload
