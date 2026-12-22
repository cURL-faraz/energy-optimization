# Optimal Energy Management Using Linear Programming

**Linear Optimization · Dr. Noshkaran · Group 6**
Faraz Arab Ameri · Danial Ghadirian · Soroush Bayat · Mehrshad Hosseini · Mohammad Samim-Pour

A small commercial building covers its hourly electricity demand from the grid, rooftop solar (8 kW) and a
battery (20 kWh). A linear program chooses grid purchases, solar use, charging, discharging and stored
energy to minimise the purchase cost over a day.

* **Instance A (24 h)** — the main model, solved with SciPy `linprog` / HiGHS dual revised simplex
  (`highs-ds`), cross-checked with HiGHS interior point (`highs-ipm`).
* **Instance B (6 h, 12:00–18:00)** — same model and parameters on a sub-horizon, solved by an exact
  (rational-arithmetic) tabular primal simplex with Bland's rule, checked against HiGHS.

All data are synthetic and illustrative (EUR). All reported numbers are produced by the code.

## Install

Requires Python ≥ 3.11.

```bash
python3 -m venv .venv
```

```bash
.venv/bin/pip install -r requirements.txt
```

## Run / reproduce

```bash
.venv/bin/python run_all.py
```

This regenerates `data/*.csv`, solves both instances, runs every validation check (assertions), runs the
6-hour tableau simplex, writes `results/` and `presentation/js/data/*.js`, and regenerates the generated
documentation (`docs/simplex_demonstration.md`, `docs/duality_analysis.md`). Tests:

```bash
.venv/bin/pytest -q
```

Notebook walkthrough: `notebooks/energy_optimization.ipynb` (`.venv/bin/jupyter lab`).

## Presentation

**Live:** https://curl-faraz.github.io/energy-optimization/?v=2 (deployed from `presentation/` by `.github/workflows/pages.yml` on every push to `main` that changes it).

Self-contained Reveal.js deck; all libraries are vendored in `presentation/vendor/` (no internet needed).
Either open `presentation/index.html` directly in a browser, or serve it:

```bash
cd presentation && python3 -m http.server 8000
```

then open http://localhost:8000. Keys: arrows/space to navigate, `F` full screen, `Esc` overview,
`S` speaker notes. The deck reads its numbers from `presentation/js/data/results.js`, which `run_all.py`
generates — re-run it after any model or data change.

## Layout

| Path | Content |
|---|---|
| `src/data.py` | deterministic synthetic data and system parameters |
| `src/model.py` | builds `c, A_eq, b_eq, A_ub, b_ub, bounds` (the only place the LP is defined) |
| `src/solve.py` | `linprog` call (HiGHS) and result container |
| `src/analysis.py` | schedule table, validation checks, duals, baselines |
| `src/simplex.py` | exact tableau simplex for the 6-hour instance, initial-basis verification |
| `src/solar_export.py` | separate six-hour extension: surplus solar sold to the grid (illustrative selling price) |
| `src/export.py`, `src/report.py` | results files, presentation data, generated docs |
| `docs/` | model (source of truth), simplex demonstration, duality, code walkthrough, assumptions, script, references |
| `results/` | schedules (CSV), `optimization_results.json`, `simplex_iterations.json`, figures |
| `presentation/` | Reveal.js deck |

Start with `docs/mathematical_model.md`.
