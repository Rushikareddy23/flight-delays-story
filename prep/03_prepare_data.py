"""
Step 3 - Build the analysis-ready datasets used by the narrative notebook.

Inputs  (from 01_ and 02_): data/bts/bts_YYYY_MM.parquet, data/raw/LCD_*.csv,
                            data/raw/eia_jet_fuel_gulf_monthly.xls
Outputs (submitted with the project):
  data/flights_ORD_ATL_DFW_DEN_2021-09_2026-08.parquet   one row = one scheduled departure
  data/weather_hourly_ORD_ATL_DFW_DEN_2021-2026.csv     one row = one routine hourly report (FM-15)
  data/eia_jet_fuel_monthly_2021-09_2026-08.csv         one row = one month

Cleaning done here:
  * BTS: only flights departing ORD, ATL, DFW or DEN (filtered in 01_), 60 monthly files stacked,
    delay flags as 0/1 integers, unused columns dropped.
  * NOAA LCDv2: kept routine hourly reports (REPORT_TYPE FM-15) only. The LCDv2 documentation lists
    miles / mph / inches, but the files are metric (visibility max 16.093 = 10 statute miles in km,
    wind ~4 m/s on average, precipitation up to 33.8 mm), so values are converted to miles, mph and
    inches. Visibility is capped at 10 miles (one ORD 2024 value read 177 km). Present-weather codes
    are grouped into five conditions.
  * EIA: monthly Gulf Coast jet fuel spot price, Sep 2021 - Aug 2026.
Run:   python 03_prepare_data.py
"""
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW, BTS, OUT = ROOT / "data" / "raw", ROOT / "data" / "bts", ROOT / "data"
HUBS = ["ORD", "ATL", "DFW", "DEN"]

# ---------------- flights
keep = ["FlightDate", "Year", "Month", "DayOfWeek", "Reporting_Airline", "Origin", "Dest",
        "CRSDepTime", "DepDelay", "DepDel15", "ArrDelay", "ArrDel15", "Cancelled", "Diverted",
        "CarrierDelay", "WeatherDelay", "NASDelay", "SecurityDelay", "LateAircraftDelay"]
f = pd.concat([pd.read_parquet(p, columns=keep) for p in sorted(BTS.glob("bts_*.parquet"))],
              ignore_index=True)
for c in ["Cancelled", "Diverted"]:
    f[c] = f[c].astype("int8")
for c in ["DepDel15", "ArrDel15"]:
    f[c] = f[c].astype("Int8")          # missing for cancelled flights
f["CRSDepTime"] = f["CRSDepTime"].astype("int16")
f.to_parquet(OUT / "flights_ORD_ATL_DFW_DEN_2021-09_2026-08.parquet", index=False)
print(f"flights: {len(f):,} rows, {f['FlightDate'].min()} to {f['FlightDate'].max()}")


# ---------------- weather
def num(s):
    return pd.to_numeric(s.astype(str).str.extract(r"(-?\d+\.?\d*)")[0], errors="coerce")


rows = []
for hub in HUBS:
    for p in sorted(RAW.glob(f"LCD_{hub}_*.csv")):
        w = pd.read_csv(p, low_memory=False, usecols=[
            "STATION", "DATE", "REPORT_TYPE", "HourlyVisibility", "HourlyWindSpeed",
            "HourlyPrecipitation", "HourlyPresentWeatherType"])
        w = w[w["REPORT_TYPE"].astype(str).str.strip() == "FM-15"].copy()
        w.insert(0, "Origin", hub)
        rows.append(w)
w = pd.concat(rows, ignore_index=True)
w = w[(w["DATE"] >= "2021-08-31") & (w["DATE"] < "2026-09-02")]
out = pd.DataFrame({
    "Origin": w["Origin"], "station": w["STATION"],
    "obs_time_lst": pd.to_datetime(w["DATE"]),
    "visibility_mi": (num(w["HourlyVisibility"]) / 1.609344).clip(upper=10).round(2),
    "wind_mph": (num(w["HourlyWindSpeed"]) * 2.236936).round(1),
})
p = w["HourlyPrecipitation"].astype(str).str.strip()
out["precip_in"] = np.where(p.str.startswith("T"), 0.001, (num(p) / 25.4).round(3))
wx = w["HourlyPresentWeatherType"].fillna("").astype(str)
out["condition"] = np.select(
    [wx.str.contains("TS"), wx.str.contains("SN|PL|FZ|SG|IC"),
     wx.str.contains("RA|DZ|SH"), wx.str.contains("FG|BR|HZ")],
    ["Thunderstorm", "Snow or ice", "Rain", "Fog, mist or haze"], "No weather reported")
out.to_csv(OUT / "weather_hourly_ORD_ATL_DFW_DEN_2021-2026.csv", index=False)
print(f"weather: {len(out):,} hourly reports")

# ---------------- fuel
fu = pd.read_excel(RAW / "eia_jet_fuel_gulf_monthly.xls", sheet_name="Data 1", skiprows=2)
fu.columns = ["date", "usd_per_gallon"]
fu["month"] = pd.to_datetime(fu["date"]).dt.strftime("%Y-%m")
fu = fu[(fu["month"] >= "2021-09") & (fu["month"] <= "2026-08")][["month", "usd_per_gallon"]]
fu.to_csv(OUT / "eia_jet_fuel_monthly_2021-09_2026-08.csv", index=False)
print(f"fuel: {len(fu)} months")
