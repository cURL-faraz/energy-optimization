"""Deterministic synthetic input data for the energy-management LP.

All profiles are ILLUSTRATIVE and SYNTHETIC. They are not market quotations or
measured data. Currency: EUR. Energy: kWh. Each period is one hour, so a
quantity in kWh per period is numerically equal to an average power in kW.

Time convention: period t = 1..24 covers the clock interval [(t-1):00, t:00).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, asdict
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"

# --------------------------------------------------------------------------
# System parameters (Section 3.3 of docs/mathematical_model.md)
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class SystemParameters:
    pv_capacity_kw: float = 8.0      # installed PV capacity (bounds A_t)
    B: float = 20.0                  # battery energy capacity [kWh]
    C_max: float = 5.0               # max charging energy per hour [kWh]
    D_max: float = 5.0               # max discharging energy per hour [kWh]
    eta_c: float = 0.95              # charging efficiency
    eta_d: float = 0.95              # discharging efficiency
    S0: float = 10.0                 # initial (and required terminal) energy [kWh]

    def as_dict(self) -> dict:
        return asdict(self)


PARAMS = SystemParameters()

# Six-hour sub-horizon used for the manual simplex demonstration:
# clock hours 12:00-18:00, i.e. periods t = 13..18 of the 24-hour instance.
SIX_HOUR_FIRST_PERIOD = 13
SIX_HOUR_LENGTH = 6

# --------------------------------------------------------------------------
# Hourly profiles (index 0 = 00:00-01:00)
# --------------------------------------------------------------------------
# Small commercial building: low overnight base load, morning ramp,
# slight lunchtime dip, afternoon/early-evening peak. [kWh per hour]
DEMAND_KWH = [
    3.2, 3.0, 2.9, 2.9, 3.0, 3.4, 4.2, 5.6, 7.2, 7.8, 7.6, 7.0,
    6.4, 6.8, 7.4, 7.8, 8.2, 8.8, 9.0, 7.6, 6.0, 4.8, 4.0, 3.5,
]

# Time-of-use purchase price [EUR/kWh]: cheap night, morning shoulder,
# moderate midday, expensive late-afternoon/evening peak.
PRICE_EUR_PER_KWH = [
    0.118, 0.112, 0.108, 0.106, 0.108, 0.115, 0.150, 0.205,
    0.235, 0.240, 0.228, 0.210, 0.196, 0.192, 0.200, 0.226,
    0.278, 0.335, 0.352, 0.341, 0.296, 0.232, 0.178, 0.140,
]

SUNRISE_H, SUNSET_H = 6.0, 20.0     # clock hours with zero output outside
PV_PERFORMANCE_RATIO = 0.95         # peak output = 0.95 x installed capacity


def solar_availability(capacity_kw: float = PARAMS.pv_capacity_kw) -> list[float]:
    """A_t: half-sine clear-sky shape evaluated at the hour midpoint.

    A_t = cap * PR * max(0, sin(pi * (h_mid - sunrise) / (sunset - sunrise))),
    rounded to 2 decimals. Zero at night, peaks at 13:00, never exceeds cap.
    """
    out = []
    for h in range(24):
        mid = h + 0.5
        x = (mid - SUNRISE_H) / (SUNSET_H - SUNRISE_H)
        val = capacity_kw * PV_PERFORMANCE_RATIO * math.sin(math.pi * x) if 0 < x < 1 else 0.0
        out.append(round(max(0.0, val), 2))
    return out


def build_24h() -> pd.DataFrame:
    df = pd.DataFrame({
        "t": range(1, 25),
        "clock": [f"{h:02d}:00-{h + 1:02d}:00" for h in range(24)],
        "demand_kWh": DEMAND_KWH,
        "solar_available_kWh": solar_availability(),
        "price_EUR_per_kWh": PRICE_EUR_PER_KWH,
    })
    _check_profiles(df)
    return df


def build_6h(df24: pd.DataFrame | None = None) -> pd.DataFrame:
    """Contiguous sub-horizon of the 24-hour data, renumbered t = 1..6.

    `source_t` keeps the period index in the 24-hour instance.
    """
    df24 = build_24h() if df24 is None else df24
    first = SIX_HOUR_FIRST_PERIOD
    sub = df24[(df24.t >= first) & (df24.t < first + SIX_HOUR_LENGTH)].copy()
    sub.insert(1, "source_t", sub.t.values)
    sub["t"] = range(1, SIX_HOUR_LENGTH + 1)
    return sub.reset_index(drop=True)


def _check_profiles(df: pd.DataFrame) -> None:
    assert len(df) == 24
    assert (df.demand_kWh > 0).all()
    assert (df.price_EUR_per_kWh > 0).all()
    A = df.solar_available_kWh
    assert (A >= 0).all() and (A <= PARAMS.pv_capacity_kw).all()
    night = [h for h in range(24) if h + 1 <= SUNRISE_H or h >= SUNSET_H]
    assert (A.iloc[night] == 0).all(), "solar must be zero at night"


def write_csvs() -> tuple[Path, Path]:
    DATA_DIR.mkdir(exist_ok=True)
    df24 = build_24h()
    df6 = build_6h(df24)
    p24, p6 = DATA_DIR / "energy_data_24h.csv", DATA_DIR / "energy_data_6h.csv"
    df24.to_csv(p24, index=False)
    df6.to_csv(p6, index=False)
    return p24, p6


def load(path: Path) -> pd.DataFrame:
    return pd.read_csv(path)


if __name__ == "__main__":
    for p in write_csvs():
        print("wrote", p)
