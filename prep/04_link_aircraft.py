"""
Step 4 - Follow each aircraft through its day (used in chapter 5, "Beyond the weather").

The flights file from step 1 only keeps departures from the four hubs, so it cannot see the flight that
brought the plane in. This step downloads the same 60 BTS monthly files again, keeps ALL U.S. flights with
their tail numbers, puts each aircraft's flights in time order (scheduled departure converted to UTC with
the airport's time zone), and links every hub departure to the same plane's previous flight.

Output: data/aircraft_links_ORD_ATL_DFW_DEN_2021-09_2026-08.parquet   one row = one hub departure that departed
  p_arr_delay   arrival delay (min) of the plane's previous flight
  turn          scheduled ground time (min) = this scheduled departure - previous flight's scheduled arrival;
                negative means the plane was still scheduled to be in the air (an aircraft swap)
  p_div         previous flight was diverted
  first         first flight of the plane's day (no flight in the previous 8 hours)
Run:   python 04_link_aircraft.py      (needs: pandas, pyarrow, requests, airportsdata)
"""
import io
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import airportsdata
import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "bts_all_us"
RAW.mkdir(parents=True, exist_ok=True)
OUT = ROOT / "data" / "aircraft_links_ORD_ATL_DFW_DEN_2021-09_2026-08.parquet"
HUBS = ["ORD", "ATL", "DFW", "DEN"]
URL = "https://transtats.bts.gov/PREZIP/On_Time_Reporting_Carrier_On_Time_Performance_1987_present_{y}_{m}.zip"
COLS = ["FlightDate", "Reporting_Airline", "Tail_Number", "Origin", "Dest", "CRSDepTime", "DepDelay", "ArrDelay",
        "Cancelled", "Diverted", "CRSElapsedTime"]
TZ = airportsdata.load("IATA")


def months(start=(2021, 9), end=(2026, 8)):
    y, m = start
    while (y, m) <= end:
        yield y, m
        m += 1
        if m == 13:
            y, m = y + 1, 1


def download(ym):
    y, m = ym
    out = RAW / f"us_{y}_{m:02d}.parquet"
    if out.exists():
        return f"{y}-{m:02d} already done"
    for attempt in range(4):
        try:
            r = requests.get(URL.format(y=y, m=m), timeout=900)
            r.raise_for_status()
            with zipfile.ZipFile(io.BytesIO(r.content)) as z:
                name = [n for n in z.namelist() if n.endswith(".csv")][0]
                df = pd.read_csv(z.open(name), usecols=COLS, low_memory=False, dtype={"Tail_Number": "string"})
            df.to_parquet(out.with_suffix(".tmp"), index=False)
            out.with_suffix(".tmp").rename(out)
            return f"{y}-{m:02d}: {len(df):,} U.S. flights"
        except Exception as e:  # retry flaky downloads
            print(f"{y}-{m:02d} attempt {attempt + 1} failed: {e}", flush=True)
            time.sleep(5)
    return f"FAILED {y}-{m:02d}"


def load_month(p):
    d = pd.read_parquet(p)
    d = d[(d["Cancelled"] == 0) & d["Tail_Number"].notna() & ~d["Tail_Number"].isin(["", "nan"])].copy()
    d["FlightDate"] = pd.to_datetime(d["FlightDate"])
    hhmm = d["CRSDepTime"].astype("int32").replace(2400, 2359)
    local = d["FlightDate"] + pd.to_timedelta(hhmm // 100, "h") + pd.to_timedelta(hhmm % 100, "m")
    o = d["Origin"].astype(str)
    key = pd.DataFrame({"o": o, "dt": d["FlightDate"]}).drop_duplicates()
    key["off"] = [pd.Timestamp(x).replace(hour=12).tz_localize(TZ.get(a, {}).get("tz", "America/Chicago"))
                  .utcoffset().total_seconds() / 60 for a, x in zip(key["o"], key["dt"])]
    off = pd.Series(key["off"].values, index=pd.MultiIndex.from_frame(key[["o", "dt"]]))
    d["dep_utc"] = local.values - pd.to_timedelta(off.reindex(pd.MultiIndex.from_arrays([o, d["FlightDate"]])).values, "m").values
    d["Origin"] = o
    d["Dest"] = d["Dest"].astype(str)
    d["Tail_Number"] = d["Tail_Number"].astype(str)
    return d


def link():
    out, prev = [], None
    for p in sorted(RAW.glob("us_*.parquet")):                   # month by month to keep memory low
        cur = load_month(p)
        carry = prev[prev["FlightDate"] >= prev["FlightDate"].max() - pd.Timedelta(days=1)] if prev is not None else None
        d = pd.concat([carry, cur]) if carry is not None else cur   # keep planes linked across month ends
        d = d.sort_values(["Tail_Number", "dep_utc"], kind="mergesort").reset_index(drop=True)
        g = d.groupby("Tail_Number", sort=False)
        p_dep, p_el = g["dep_utc"].shift(1), g["CRSElapsedTime"].shift(1)
        d["p_arr_delay"] = g["ArrDelay"].shift(1)
        d["p_div"] = g["Diverted"].shift(1)
        gap_h = (d["dep_utc"] - p_dep).dt.total_seconds() / 3600
        d["turn"] = (d["dep_utc"] - p_dep).dt.total_seconds() / 60 - p_el
        d["first"] = gap_h.isna() | (gap_h > 8)
        h = d[d["Origin"].isin(HUBS) & d["DepDelay"].notna() & (d["FlightDate"] >= cur["FlightDate"].min())]
        out.append(h[["FlightDate", "Reporting_Airline", "Tail_Number", "Origin", "Dest", "CRSDepTime", "DepDelay",
                      "dep_utc", "p_arr_delay", "p_div", "turn", "first"]])
        prev = cur
    a = pd.concat(out, ignore_index=True)
    a["turn"] = a["turn"].where(~a["first"])                     # no ground time for the first flight of the day
    a["late"] = (a["DepDelay"] >= 15).astype("int8")
    for c in ["Reporting_Airline", "Origin", "Dest", "Tail_Number"]:
        a[c] = a[c].astype("category")
    a["p_div"] = a["p_div"].fillna(0).astype("int8")
    for c in ["DepDelay", "p_arr_delay", "turn"]:
        a[c] = a[c].astype("float32")
    a.to_parquet(OUT, index=False)
    print(f"aircraft links: {len(a):,} hub departures, {a['late'].mean():.1%} late")


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=4) as pool:
        for msg in pool.map(download, list(months())):
            print(msg, flush=True)
    link()
