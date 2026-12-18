"""Recalculate the figure datasets from the packaged extracts (original four figures plus the extended chapters)."""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

HUBS = {"ORD": ("America/Chicago", -6), "ATL": ("America/New_York", -5),
        "DFW": ("America/Chicago", -6), "DEN": ("America/Denver", -7)}
CAUSES = dict(LateAircraftDelay="Late-arriving aircraft", CarrierDelay="Airline operations",
              NASDelay="Air traffic system", WeatherDelay="Extreme weather", SecurityDelay="Security")
WEATHER_NONE = "No weather reported"


def obs_match(frame, weather, *, hours, kind, column):
    reports = weather if kind is None else weather[weather.condition.isin(kind)]
    reports = reports[["utc", "condition", "wind_mph"]].rename(columns={"utc": column})
    return pd.merge_asof(frame, reports, left_on="time", right_on=column,
                         direction="backward", tolerance=pd.Timedelta(hours=hours))


def tally(totals, key, values):
    totals[key][0] += len(values)
    totals[key][1] += int(values.sum())


def verify(root):
    payload = json.loads((root / "chart_data.json").read_text(encoding="utf-8"))
    files = root / "data"
    flight_path, = files.glob("flights_*.parquet")
    aircraft_path, = files.glob("aircraft_links_*.parquet")
    weather_path, = files.glob("weather_*.csv")
    fuel_path, = files.glob("eia_*.csv")
    assert pq.ParquetFile(flight_path).metadata.num_rows == 6085003
    assert pq.ParquetFile(aircraft_path).metadata.num_rows == 5979676
    weather = pd.read_csv(weather_path, parse_dates=["obs_time_lst"])
    assert len(pd.read_csv(fuel_path)) == 60
    fcolumns = ["Origin", "FlightDate", "Month", "CRSDepTime", "Cancelled", "Diverted",
                "DepDelay", "DepDel15", *CAUSES]
    lcolumns = ["Origin", "dep_utc", "late", "first", "p_arr_delay", "turn"]
    months, hours, sizes, cause_values, volumes = [], [], [], [], []
    totals = [[0, 0] for _ in range(8)]
    for hub, (zone, offset) in HUBS.items():
        flights = pd.read_parquet(flight_path, columns=fcolumns, filters=[("Origin","=",hub)])
        flights["FlightDate"] = pd.to_datetime(flights.FlightDate)
        flights["year"] = flights.FlightDate.dt.year
        flights["hour"] = (flights.CRSDepTime // 100).clip(0, 23)
        flights["summer"] = flights.Month.isin([6, 7, 8])
        dep = flights.loc[flights.Cancelled.eq(0) & flights.DepDelay.notna()].copy()
        assert dep.DepDel15.isin([0,1]).all()
        months.append(dep.groupby(["Origin","year","Month"]).DepDel15.agg(["sum","size"]))
        hours.append(dep.groupby(["Origin","summer","hour"]).DepDel15.agg(["sum","size"]))
        volumes.append(flights.groupby(["Origin","hour"]).size())
        done = flights.loc[flights.Cancelled.eq(0) & flights.Diverted.eq(0)]
        groups = done.groupby(["Origin","hour"])
        sizes.append(groups.size())
        cause_values.append(groups[list(CAUSES)].sum())
        w = weather.loc[weather.Origin.eq(hub)].copy()
        w["utc"] = (w.obs_time_lst - pd.Timedelta(hours=offset)).astype("datetime64[ns]")
        w = w.sort_values("utc")
        hhmm = dep.CRSDepTime.replace(2400,2359)
        local = dep.FlightDate + pd.to_timedelta(hhmm//100,unit="h") + pd.to_timedelta(hhmm%100,unit="m")
        utc = local.dt.tz_localize(zone,ambiguous="NaT",nonexistent="shift_forward").dt.tz_convert(None)
        clean = pd.DataFrame({"time":utc.astype("datetime64[ns]"),"late":dep.DepDel15,"hour":dep.hour}).dropna().sort_values("time")
        nearby = obs_match(clean,w,hours=1.5,kind=None,column="near_time")
        storm = obs_match(clean,w,hours=8,kind=["Thunderstorm"],column="storm_time")
        elapsed = (storm.time-storm.storm_time).dt.total_seconds()/3600
        clear = nearby.condition.eq(WEATHER_NONE)
        late = nearby.late
        tally(totals,0,late[clear])
        tally(totals,1,late[nearby.condition.eq("Thunderstorm")])
        evening = nearby.hour.between(14,21)
        tally(totals,2,late[clear & evening & elapsed.isna()])
        tally(totals,3,late[clear & evening & elapsed.between(2,8,inclusive="left")])
        links = pd.read_parquet(aircraft_path,columns=lcolumns,filters=[("Origin","=",hub)])
        links = links.rename(columns={"dep_utc":"time"}).dropna(subset=["time"]).sort_values("time")
        links["time"] = links.time.astype("datetime64[ns]")
        near = obs_match(links,w,hours=1.5,kind=None,column="near_time")
        prev_bad = obs_match(links,w,hours=12,kind=["Thunderstorm","Snow or ice"],column="bad_time")
        calm = near.condition.eq(WEATHER_NONE) & near.wind_mph.lt(20) & prev_bad.bad_time.isna() & ~near["first"]
        late = near.late
        tally(totals,4,late[calm & near.p_arr_delay.lt(15)])
        tally(totals,5,late[calm & near.p_arr_delay.ge(30)])
        tally(totals,6,late[calm & near.p_arr_delay.ge(15) & near.turn.ge(90)])
        tally(totals,7,late[calm & near.p_arr_delay.ge(15) & near.turn.between(0,40,inclusive="left")])
        print(f"{hub}: checked {len(flights):,} scheduled records",flush=True)

    def pooled(frame, hub, *key):
        if hub == "All hubs":
            return frame.groupby(level=list(range(1,frame.index.nlevels))).sum().loc[key if len(key)>1 else key[0]]
        return frame.loc[(hub,*key)]

    month = pd.concat(months)
    hour = pd.concat(hours)
    volume = pd.concat(volumes)
    size = pd.concat(sizes)
    cause = pd.concat(cause_values)
    for hub,year,m,rate,n in payload["month"]:
        g = pooled(month,hub,year,m)
        assert g["size"] == n and np.isclose(g["sum"]/n,rate,atol=1e-10)
    for hub,season,h,rate,n,per_day in payload["hour"]:
        g = pooled(hour,hub,season=="Jun–Aug",h)
        assert g["size"] == n and np.isclose(g["sum"]/n,rate,atol=1e-10)
        if per_day is not None:
            assert np.isclose(pooled(volume,hub,h)/1826,per_day)
    for hub,label,h,value in payload["cause"]:
        column, = [c for c,n in CAUSES.items() if n==label]
        assert np.isclose(pooled(cause,hub,h)[column]/pooled(size,hub,h),value)
    reasons = {(r[0], r[1]): r for r in payload["reasons"]}
    for i, key in enumerate(["thunderstorm", "hangover", "inbound", "tight_late"]):
        row = reasons[("All hubs", key)]
        for j in range(2):
            n, late = totals[2*i+j]
            assert n == row[9+j] and np.isclose(late/n, row[7+j], atol=1e-10), (key, j, n, late/n, row[9+j], row[7+j])
    for h in [6,8,19]:
        g = hour.groupby(level=["hour"]).sum().loc[h]
        print(f"{h}:00 pooled rate {g['sum']/g['size']:.3%}")
    verify_extended(root, payload, flight_path, aircraft_path, weather)
    n = sum(map(len,payload.values()))
    print(f"Verified all {n} chart data rows and comparison groups against the packaged extracts.")


def verify_extended(root, payload, flight_path, aircraft_path, weather):
    """Independent checks for the figures added by extra_figures.py (chapters 4-6)."""
    # 1. every reason row is complete, and hub rows add up to the all-hubs row
    reasons = {(r[0], r[1]): r for r in payload["reasons"]}
    for (hub, key), r in reasons.items():
        if hub != "All hubs":
            continue
        parts = [reasons[(h, key)] for h in HUBS]
        for k in (9, 10):
            assert sum(p[k] for p in parts) == r[k], (key, k)
        for k, nk in ((7, 9), (8, 10)):
            late = sum(p[k] * p[nk] for p in parts if p[nk])
            assert np.isclose(late / r[nk], r[k]), (key, k)
    # 2. daily rates and event windows from the flights file
    f = pd.read_parquet(flight_path, columns=["FlightDate", "Cancelled", "DepDelay", "DepDel15"])
    f["FlightDate"] = pd.to_datetime(f.FlightDate)
    dep = f[f.Cancelled.eq(0) & f.DepDelay.notna()].groupby("FlightDate").DepDel15.agg(["sum", "size"])
    canc = f.groupby("FlightDate").Cancelled.agg(["sum", "size"])
    assert len(payload["days"]) == len(dep) == 1826
    for d, rate, n, c, rank, wx in payload["days"]:
        g = dep.loc[d]
        assert g["size"] == n and abs(g["sum"] / n - rate) < 1e-5 and abs(canc.loc[d, "sum"] / canc.loc[d, "size"] - c) < 1e-5
    for name, a, b, metric, num, den in payload["events"]:
        g = (dep if metric == "late" else canc).loc[a:b].sum()
        assert g["sum"] == num and g["size"] == den, name
    # 3. hand-off grid recomputed from the aircraft links with the calm-day definition
    bins_in, lab_in = [-1e9, 0, 15, 30, 60, 120, 1e9], ["Early", "0–14 min", "15–29 min", "30–59 min", "1–2 h", "2 h+"]
    bins_gt, lab_gt = [0, 30, 45, 60, 90, 120, 1e9], ["Under 30 min", "30–44 min", "45–59 min", "60–89 min", "90–119 min", "2 h+"]
    cells = []
    for hub, (zone, offset) in HUBS.items():
        w = weather.loc[weather.Origin.eq(hub)].copy()
        w["utc"] = (w.obs_time_lst - pd.Timedelta(hours=offset)).astype("datetime64[ns]")
        w = w.sort_values("utc")
        links = pd.read_parquet(aircraft_path, columns=["Origin", "dep_utc", "late", "first", "p_arr_delay", "turn"], filters=[("Origin", "=", hub)])
        links = links.rename(columns={"dep_utc": "time"}).dropna(subset=["time"]).sort_values("time")
        links["time"] = links.time.astype("datetime64[ns]")
        near = obs_match(links, w, hours=1.5, kind=None, column="near_time")
        bad = obs_match(links, w, hours=12, kind=["Thunderstorm", "Snow or ice"], column="bad_time")
        keep = near.condition.eq(WEATHER_NONE) & near.wind_mph.lt(20) & bad.bad_time.isna() & ~near["first"] & near.turn.ge(0) & near.p_arr_delay.notna()
        g = near[keep]
        t = g.late.groupby([pd.cut(g.p_arr_delay, bins_in, right=False, labels=lab_in), pd.cut(g.turn, bins_gt, right=False, labels=lab_gt)], observed=True).agg(["sum", "size"])
        cells.append(t.assign(hub=hub))
    grid = pd.concat(cells)
    allh = grid.groupby(level=[0, 1], observed=True)[["sum", "size"]].sum()
    for hub, a, b, rate, n in payload["handoff"]:
        g = allh.loc[(a, b)] if hub == "All hubs" else grid[grid.hub.eq(hub)].loc[(a, b)]
        assert g["size"] == n and np.isclose(g["sum"] / n, rate), (hub, a, b)
    links = pd.read_parquet(aircraft_path, columns=["CRSDepTime", "first"])
    prior = (~links["first"].astype(bool)).groupby((links.CRSDepTime // 100).clip(0, 23)).agg(["sum", "size"])
    for h, share, n in payload["prior_leg"]:
        assert prior.loc[h, "size"] == n and np.isclose(prior.loc[h, "sum"] / n, share), h
    print(f"Extended figures: {len(payload['reasons'])} reason rows, {len(payload['handoff'])} grid cells, "
          f"{len(payload['days'])} days and {len(payload['events'])} event windows checked.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("project", type=Path)
    verify(parser.parse_args().project)
