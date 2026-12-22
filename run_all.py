"""End-to-end pipeline: data -> models -> HiGHS solves -> validation -> exports.

    .venv/bin/python run_all.py
"""
from __future__ import annotations

from src.analysis import baselines, simultaneous_charge_discharge, validate
from src.data import build_24h, build_6h, write_csvs
from src.export import RESULTS_DIR, export_all
from src.model import build_model
from src.simplex import run_six_hour_demo
from src.solar_export import run_solar_export
from src.solve import solve


def main() -> None:
    write_csvs()
    df24 = build_24h()
    model24, model6 = build_model(df24), build_model(build_6h(df24))

    ds24 = solve(model24, "highs-ds")      # primary: HiGHS dual revised simplex
    ipm24 = solve(model24, "highs-ipm")    # cross-check: interior point
    ds6 = solve(model6, "highs-ds")
    diff = abs(ds24.objective - ipm24.objective)
    assert diff <= 1e-6 * max(1.0, abs(ds24.objective)), f"ds vs ipm differ by {diff:.3e}"

    val24, val6 = validate(model24, ds24), validate(model6, ds6)
    base24, base6 = baselines(model24, ds24), baselines(model6, ds6)

    # Manual (exact tableau) simplex is a required deliverable: any failure stops
    # the pipeline. Old outputs are deleted first so they can never be reused.
    for stale in ("simplex_iterations.json", "simplex_initial_exact.json"):
        (RESULTS_DIR / stale).unlink(missing_ok=True)
    simplex6 = run_six_hour_demo(model6, RESULTS_DIR / "simplex_iterations.json")

    export_all(model24, ds24, ipm24, model6, ds6, val24, val6, base24, base6, simplex6)

    # Extension: separate six-hour scenario with solar export (own files, originals untouched)
    export6 = run_solar_export(build_6h(df24), ds6)

    print(f"24h optimum  highs-ds  = {ds24.objective:.6f} EUR  (nit={ds24.nit})")
    print(f"             highs-ipm = {ipm24.objective:.6f} EUR  (nit={ipm24.nit}, |diff|={diff:.2e})")
    print(f"24h baselines: grid-only {base24['grid_only']['cost']:.4f}, "
          f"solar-only {base24['solar_only']['cost']:.4f}")
    print(f"6h optimum   highs-ds  = {ds6.objective:.6f} EUR  (nit={ds6.nit})")
    print(f"max validation residual 24h = {max(val24.values()):.2e}, 6h = {max(val6.values()):.2e}")
    cmp6 = export6["comparison"]
    print(f"6h + solar export      = {cmp6['z_export']:.6f} EUR  "
          f"(saving {cmp6['saving']:.6f} EUR, {cmp6['saving_percent']:.3f} %)")
    for label, m, r in (("24h", model24, ds24), ("6h", model6, ds6)):
        sim = simultaneous_charge_discharge(m, r)
        if sim:
            print(f"{label}: simultaneous charge/discharge at t = {[h['t'] for h in sim]}")
    print("wrote results/ and presentation/js/data/results.js")

    # Render the explanatory docs from the files just written (no hand-typed numbers).
    from src.report import render_all
    for path in render_all():
        print("wrote", path.relative_to(path.parents[1]))


if __name__ == "__main__":
    main()
