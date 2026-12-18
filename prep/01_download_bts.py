"""
Step 1 - Download BTS Reporting Carrier On-Time Performance files (one ZIP per month),
keep only flights DEPARTING from ORD, ATL, DFW, DEN, and save each month as Parquet.

Study window: September 2021 - August 2026 (60 months).
Source: https://www.transtats.bts.gov/PREZIP/
Run:   python 01_download_bts.py
"""
import io
from concurrent.futures import ThreadPoolExecutor
import zipfile
from pathlib import Path

import pandas as pd
import requests

HUBS = ["ORD", "ATL", "DFW", "DEN"]
OUT = Path(__file__).resolve().parent.parent / "data" / "bts"
OUT.mkdir(parents=True, exist_ok=True)

URL = ("https://transtats.bts.gov/PREZIP/"
       "On_Time_Reporting_Carrier_On_Time_Performance_1987_present_{y}_{m}.zip")

COLS = [
    "Year", "Month", "DayofMonth", "DayOfWeek", "FlightDate",
    "Reporting_Airline", "Flight_Number_Reporting_Airline",
    "Origin", "Dest", "CRSDepTime", "DepTime", "DepDelay", "DepDel15",
    "CRSArrTime", "ArrDelay", "ArrDel15", "Cancelled", "CancellationCode",
    "Diverted", "Distance", "CarrierDelay", "WeatherDelay", "NASDelay",
    "SecurityDelay", "LateAircraftDelay",
]


def months(start=(2021, 9), end=(2026, 8)):
    y, m = start
    while (y, m) <= end:
        yield y, m
        m += 1
        if m == 13:
            y, m = y + 1, 1


def get_month(y, m):
    out = OUT / f"bts_{y}_{m:02d}.parquet"
    if out.exists():
        return f"{y}-{m:02d} already done"
    r = requests.get(URL.format(y=y, m=m), timeout=600)
    r.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        name = [n for n in z.namelist() if n.endswith(".csv")][0]
        with z.open(name) as f:
            df = pd.read_csv(f, usecols=COLS, low_memory=False,
                             dtype={"CancellationCode": "string"})
    total = len(df)
    df = df[df["Origin"].isin(HUBS)]
    tmp = out.with_suffix(".tmp")
    df.to_parquet(tmp, index=False)
    tmp.rename(out)
    return f"{y}-{m:02d}: {total:,} US flights -> {len(df):,} from 4 hubs"


def get_with_retry(ym):
    y, m = ym
    for attempt in range(3):
        try:
            return get_month(y, m)
        except Exception as e:  # retry flaky downloads
            print(f"{y}-{m:02d} attempt {attempt + 1} failed: {e}", flush=True)
    return f"FAILED {y}-{m:02d}"


if __name__ == "__main__":
    # 4 downloads at a time; each finished month is skipped on a re-run
    with ThreadPoolExecutor(max_workers=3) as pool:
        for msg in pool.map(get_with_retry, list(months())):
            print(msg, flush=True)
