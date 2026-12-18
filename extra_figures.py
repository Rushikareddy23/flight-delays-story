"""Compute the extended figure data (every-reason ranking, delay hand-off grid, daily strip) from the packaged extracts.

Run once after the extracts are prepared:   python extra_figures.py .
It adds the keys "reasons", "handoff", "days", "events" and "prior_leg" to chart_data.json and writes matching CSVs to chart_tables/.
Definitions (also in the project article):
  late          departure 15+ minutes after schedule (DepDel15 / DepDelay >= 15); cancelled flights excluded
  weather match latest NOAA routine report up to 90 minutes before scheduled departure (local standard time -> UTC)
  calm          no weather reported in that window, no thunderstorm or snow at the hub in the previous 12 hours,
                wind under 20 mph. Every "Not weather" row is measured on calm departures only.
  linked        the aircraft had an earlier flight within 8 hours (not the first flight of its day)
"""
import argparse
import csv
import json
from pathlib import Path

import numpy as np
import pandas as pd

HUBS = {"ORD": ("America/Chicago", -6), "ATL": ("America/New_York", -5),
        "DFW": ("America/Chicago", -6), "DEN": ("America/Denver", -7)}
NONE = "No weather reported"
REGIONAL = {"9E", "MQ", "OO", "YX", "OH", "YV", "QX", "ZW", "G7", "C5", "PT", "EV", "CP"}
# key, kind, label, note, reference group, condition group
ROWS = [
    ("thunderstorm", "Weather", "Thunderstorm at departure", "vs no weather reported", "no weather reported", "thunderstorm"),
    ("snow", "Weather", "Snow or ice at departure", "vs no weather reported", "no weather reported", "snow or ice"),
    ("rain", "Weather", "Rain at departure", "vs no weather reported", "no weather reported", "rain"),
    ("hangover", "Weather", "Storm earlier in the day", "clear now · 2–9 p.m. departures", "no storm in prior 8 h", "storm 2–8 h earlier"),
    ("dest_storm", "Weather", "Storm at the destination hub", "clear at the departure hub", "destination clear", "thunderstorm at destination"),
    ("wind", "Weather", "Strong wind, nothing falling", "clear sky", "wind up to 10 mph", "wind 30+ mph"),
    ("fog", "Weather", "Dense fog, nothing falling", "no rain, snow or storm", "visibility 10 miles", "visibility under 1 mile"),
    ("swap", "Not weather", "Aircraft swap", "plane still scheduled to be flying elsewhere", "normal rotation", "swapped-in plane"),
    ("tight_late", "Not weather", "Late plane + tight turnaround", "inbound 15+ min late", "90+ min on the ground", "under 40 min on the ground"),
    ("diverted", "Not weather", "Plane's previous flight diverted", "landed somewhere else first", "previous flight not diverted", "previous flight diverted"),
    ("inbound", "Not weather", "Plane's previous flight late", "arrival delay of the inbound flight", "under 15 min late", "30+ min late"),
    ("tight", "Not weather", "Tight turnaround", "scheduled ground time", "60–90 min", "under 40 min"),
    ("air_else", "Not weather", "Airline struggling at its other hubs", "same airline, same day", "under 10% late elsewhere", "over 50% late elsewhere"),
    ("problem_plane", "Not weather", "Problem plane", "this aircraft's record last month", "late under 10% last month", "late over 50% last month"),
    ("after_cancel", "Not weather", "Morning after mass cancellations", "5–9 a.m., same hub", "under 1% cancelled the day before", "10%+ cancelled the day before"),
    ("busy", "Not weather", "Heaviest schedule days", "within each hub", "lightest fifth of days", "busiest fifth of days"),
    ("xmas", "Not weather", "Christmas to New Year", "Dec 20 – Jan 3", "ordinary days", "Dec 20 – Jan 3"),
    ("sunday", "Not weather", "Sunday", "vs Tuesday", "Tuesdays", "Sundays"),
    ("slot", "Not weather", "Crowded departure slot", "15-minute slots, within each hub", "quietest fifth", "busiest fifth"),
    ("regional", "Not weather", "Regional partner airline", "e.g. Endeavor, Envoy, SkyWest", "mainline airlines", "regional partners"),
    ("tg_wed", "Not weather", "Wednesday before Thanksgiving", "vs ordinary days", "ordinary days", "Wednesday before Thanksgiving"),
]
IN_BINS = [-1e9, 0, 15, 30, 60, 120, 1e9]
IN_LAB = ["Early", "0–14 min", "15–29 min", "30–59 min", "1–2 h", "2 h+"]
GT_BINS = [0, 30, 45, 60, 90, 120, 1e9]
GT_LAB = ["Under 30 min", "30–44 min", "45–59 min", "60–89 min", "90–119 min", "2 h+"]


def thanksgiving(y):
    d = pd.Timestamp(f"{y}-11-01")
    return d + pd.Timedelta(days=(3 - d.dayofweek) % 7 + 21)


def to_utc(dates, hhmm, zone):
    hhmm = hhmm.replace(2400, 2359)
    local = dates + pd.to_timedelta(hhmm // 100, unit="h") + pd.to_timedelta(hhmm % 100, unit="m")
    return local.dt.tz_localize(zone, ambiguous="NaT", nonexistent="shift_forward").dt.tz_convert(None).astype("datetime64[ns]")


def asof(frame, reports, cols, hours, name):
    r = reports[["utc", *cols]].rename(columns={"utc": name})
    return pd.merge_asof(frame.sort_values("time"), r, left_on="time", right_on=name,
                         direction="backward", tolerance=pd.Timedelta(hours=hours))


def build(root):
    data = root / "data"
    flights_p, = data.glob("flights_*.parquet")
    links_p, = data.glob("aircraft_links_*.parquet")
    weather_p, = data.glob("weather_*.csv")
    W = pd.read_csv(weather_p, parse_dates=["obs_time_lst"])
    W["utc"] = (W.obs_time_lst - pd.to_timedelta(W.Origin.map({h: o for h, (_, o) in HUBS.items()}), unit="h")).astype("datetime64[ns]")
    W = W.sort_values("utc")
    tgs = [thanksgiving(y) for y in range(2021, 2026)]
    tg_wed_days = {t - pd.Timedelta(days=1) for t in tgs}
    tg_sun_days = {t + pd.Timedelta(days=3) for t in tgs}

    # ---- day-level context from the flights file
    F = pd.read_parquet(flights_p, columns=["FlightDate", "Origin", "Cancelled", "DepDel15", "DepDelay"])
    F["FlightDate"] = pd.to_datetime(F.FlightDate)
    F["Origin"] = F.Origin.astype(str)
    day = F.groupby(["Origin", "FlightDate"]).agg(sched=("Cancelled", "size"), canc=("Cancelled", "mean")).reset_index()
    day = day.sort_values(["Origin", "FlightDate"])
    prev = day.groupby("Origin").FlightDate.shift(1)
    day["prev_canc"] = np.where(day.FlightDate - prev == pd.Timedelta(days=1), day.groupby("Origin").canc.shift(1), np.nan)
    day["vol_q"] = day.groupby("Origin").sched.transform(lambda s: pd.qcut(s, 5, labels=False))
    dep = F[F.Cancelled.eq(0) & F.DepDelay.notna()]
    days = dep.groupby("FlightDate").DepDel15.agg(["sum", "size"]).join(F.groupby("FlightDate").Cancelled.agg(["sum", "size"]), rsuffix="_c")
    del F, dep

    # ---- aircraft links (one row per departed hub flight)
    L = pd.read_parquet(links_p)
    L["Origin"] = L.Origin.astype(str)
    L["FlightDate"] = pd.to_datetime(L.FlightDate)
    L["time"] = L.dep_utc.astype("datetime64[ns]")
    L["hour"] = (L.CRSDepTime // 100).clip(0, 23)
    # same airline's late rate at the other three hubs that day
    ad = L.groupby(["Reporting_Airline", "FlightDate", "Origin"], observed=True).late.agg(["sum", "size"]).reset_index()
    tot = ad.groupby(["Reporting_Airline", "FlightDate"], observed=True)[["sum", "size"]].transform("sum")
    ad["air_else"] = (tot["sum"] - ad["sum"]) / (tot["size"] - ad["size"]).replace(0, np.nan)
    L = L.merge(ad[["Reporting_Airline", "FlightDate", "Origin", "air_else"]], on=["Reporting_Airline", "FlightDate", "Origin"], how="left")
    # this aircraft's late rate at the four hubs in the previous calendar month (10+ departures)
    L["ym"] = L.FlightDate.dt.to_period("M")
    tm = L.groupby(["Tail_Number", "ym"], observed=True).late.agg(["mean", "size"]).reset_index()
    tm = tm[tm["size"] >= 10].rename(columns={"mean": "tail_prev"})
    tm["ym"] = tm.ym + 1
    L = L.merge(tm[["Tail_Number", "ym", "tail_prev"]], on=["Tail_Number", "ym"], how="left")
    slot = (L.CRSDepTime // 100 * 4 + L.CRSDepTime % 100 // 15).astype("int16")
    L["slot_n"] = L.groupby([L.Origin, L.FlightDate, slot]).late.transform("size")
    L["slot_q"] = L.groupby("Origin").slot_n.transform(lambda s: pd.qcut(s.rank(method="first"), 5, labels=False))
    L = L.merge(day[["Origin", "FlightDate", "prev_canc", "vol_q"]], on=["Origin", "FlightDate"], how="left")

    rows, grid, wxday = [], [], []
    for hub, (zone, _) in HUBS.items():
        w = W[W.Origin == hub]
        x = L[L.Origin == hub].dropna(subset=["time"]).reset_index(drop=True)
        # (a) aircraft-linked and calm-day rows: match on the linked file's UTC departure time
        x = asof(x, w, ["condition", "wind_mph", "visibility_mi"], 1.5, "near")
        x = asof(x, w[w.condition.isin(["Thunderstorm", "Snow or ice"])], [], 12, "bad")
        # (b) weather rows: local scheduled time converted with the airport's time zone, exactly as in audit.py
        #     (the two departures in the ambiguous daylight-saving hour are dropped there, so they are dropped here)
        x["wtime"] = to_utc(x.FlightDate, x.CRSDepTime, zone)
        xw = x.loc[x.wtime.notna(), ["wtime"]].rename(columns={"wtime": "time"}).reset_index()
        xw = asof(xw, w, ["condition", "wind_mph", "visibility_mi"], 1.5, "wnear")
        xw = asof(xw, w[w.condition.eq("Thunderstorm")], [], 8, "storm")
        xw["dest_cond"] = pd.Series(None, index=xw.index, dtype=object)
        dest = x.Dest.astype(str).reindex(xw["index"]).values
        for d in HUBS:
            if d == hub:
                continue
            i = dest == d
            if i.any():
                m = asof(xw.loc[i, ["time"]].reset_index(), W[W.Origin == d], ["condition"], 1.5, "dnear").set_index("index")
                xw.loc[m.index, "dest_cond"] = m.condition.astype(object)
        xw = xw.set_index("index").reindex(x.index)
        wcond, wwind, wvis = xw.condition, xw.wind_mph, xw.visibility_mi
        since = (xw.time - xw.storm).dt.total_seconds() / 3600
        wclear = wcond.eq(NONE)
        clear = x.condition.eq(NONE)
        calm = clear & x.wind_mph.lt(20) & x.bad.isna()
        linked = ~x["first"].astype(bool)
        lin = calm & linked
        late_in = x.p_arr_delay.ge(15)
        d = x.FlightDate
        xmas = ((d.dt.month == 12) & (d.dt.day >= 20)) | ((d.dt.month == 1) & (d.dt.day <= 3))
        ordinary = ~(d.isin(tg_wed_days) | d.isin(tg_sun_days) | xmas)
        nofall = wcond.isin([NONE, "Fog, mist or haze"])
        eve = x.hour.between(14, 21)
        morn = x.hour.between(5, 9)
        regional = x.Reporting_Airline.astype(str).isin(REGIONAL)
        G = {
            "thunderstorm": (wclear, wcond.eq("Thunderstorm")),
            "snow": (wclear, wcond.eq("Snow or ice")),
            "rain": (wclear, wcond.eq("Rain")),
            "hangover": (wclear & eve & since.isna(), wclear & eve & since.between(2, 8, inclusive="left")),
            "dest_storm": (wclear & xw.dest_cond.eq(NONE), wclear & xw.dest_cond.eq("Thunderstorm")),
            "wind": (wclear & wwind.le(10), wclear & wwind.ge(30)),
            "fog": (nofall & wvis.ge(10), nofall & wvis.lt(1)),
            "swap": (lin & x.turn.ge(0), lin & x.turn.lt(0)),
            "tight_late": (lin & late_in & x.turn.ge(90), lin & late_in & x.turn.between(0, 40, inclusive="left")),
            "diverted": (lin & x.p_div.eq(0), lin & x.p_div.eq(1)),
            "inbound": (lin & x.p_arr_delay.lt(15), lin & x.p_arr_delay.ge(30)),
            "tight": (lin & x.turn.between(60, 90, inclusive="left"), lin & x.turn.between(0, 40, inclusive="left")),
            "air_else": (calm & x.air_else.le(0.10), calm & x.air_else.gt(0.50)),
            "problem_plane": (calm & x.tail_prev.le(0.10), calm & x.tail_prev.gt(0.50)),
            "after_cancel": (calm & morn & x.prev_canc.lt(0.01), calm & morn & x.prev_canc.ge(0.10)),
            "busy": (calm & x.vol_q.eq(0), calm & x.vol_q.eq(4)),
            "xmas": (calm & ordinary, calm & xmas),
            "sunday": (calm & d.dt.dayofweek.eq(1), calm & d.dt.dayofweek.eq(6)),
            "slot": (calm & x.slot_q.eq(0), calm & x.slot_q.eq(4)),
            "regional": (calm & ~regional, calm & regional),
            "tg_wed": (calm & ordinary, calm & d.isin(tg_wed_days)),
        }
        for k, (b, t) in G.items():
            for grp, mask in (("ref", b), ("cond", t)):
                s = x.late[mask.fillna(False)]
                rows.append((hub, k, grp, int(s.sum()), int(len(s))))
        # hand-off grid: calm, linked, normal rotation (no swap)
        g = x[lin & x.turn.ge(0) & x.p_arr_delay.notna()]
        gi = pd.cut(g.p_arr_delay, IN_BINS, right=False, labels=IN_LAB)
        gt = pd.cut(g.turn, GT_BINS, right=False, labels=GT_LAB)
        for (a, b), s in g.late.groupby([gi, gt], observed=True):
            grid.append((hub, a, b, int(s.sum()), int(len(s))))
        wxday.append(x.assign(bad_now=wcond.isin(["Thunderstorm", "Snow or ice"])).groupby("FlightDate").bad_now.agg(["sum", "size"]))
        print(f"{hub}: {len(x):,} departures, {calm.mean():.1%} calm", flush=True)

    R = pd.DataFrame(rows, columns=["hub", "key", "grp", "late", "n"])
    R = pd.concat([R, R.groupby(["key", "grp"], as_index=False)[["late", "n"]].sum().assign(hub="All hubs")])
    meta = {r[0]: r for r in ROWS}
    reasons = []
    for hub in ["All hubs", *HUBS]:
        for k in meta:
            ref = R[(R.hub == hub) & (R.key == k) & (R.grp == "ref")].iloc[0]
            con = R[(R.hub == hub) & (R.key == k) & (R.grp == "cond")].iloc[0]
            _, kind, label, note, rl, cl = meta[k]
            reasons.append([hub, k, kind, label, note, rl, cl,
                            ref.late / ref.n if ref.n else None, con.late / con.n if con.n else None, int(ref.n), int(con.n)])
    Gd = pd.DataFrame(grid, columns=["hub", "inbound", "ground", "late", "n"])
    Gd = pd.concat([Gd, Gd.groupby(["inbound", "ground"], as_index=False, observed=True)[["late", "n"]].sum().assign(hub="All hubs")])
    handoff = [[r.hub, r.inbound, r.ground, r.late / r.n, int(r.n)] for r in Gd.itertuples()]
    wd = pd.concat(wxday).groupby(level=0).sum()
    days = days.join((wd["sum"] / wd["size"]).rename("wx_share"))
    # share of departures whose aircraft already flew earlier that day (not the first flight of its day), by hour
    hr = L.assign(prior=~L["first"].astype(bool)).groupby("hour").prior.agg(["sum", "size"])
    prior_leg = [[int(h), float(r["sum"] / r["size"]), int(r["size"])] for h, r in hr.iterrows() if 5 <= h <= 23]
    ev = []  # dated public events (sources in the project article) with the matching flight outcomes
    for name, a, b, metric in [("CrowdStrike outage", "2024-07-19", "2024-07-19", "late"),
                               ("FAA NOTAM outage", "2023-01-11", "2023-01-11", "late"),
                               ("FAA staffing-related flight reductions", "2025-11-07", "2025-11-16", "cancelled")]:
        win = days.loc[a:b]
        num = int(win["sum"].sum() if metric == "late" else win["sum_c"].sum())
        den = int(win["size"].sum() if metric == "late" else win["size_c"].sum())
        ev.append([name, a, b, metric, num, den])
    pa, pb = pd.Timestamp("2025-10-07"), pd.Timestamp("2025-10-16")   # same dates one month earlier
    prior = days.loc[pa:pb]
    ev.append(["Same dates one month earlier (Oct 7-16, 2025)", "2025-10-07", "2025-10-16", "cancelled",
               int(prior["sum_c"].sum()), int(prior["size_c"].sum())])
    days = days.reset_index()
    days["rate"] = days["sum"] / days["size"]
    days["rank"] = days.rate.rank(ascending=False, method="first").astype(int)
    day_rows = [[r.FlightDate.strftime("%Y-%m-%d"), round(r.rate, 5), int(r.size), round(r.sum_c / r.size_c, 5), int(r.rank), round(r.wx_share, 4)]
                for r in days.itertuples()]
    return reasons, handoff, day_rows, ev, prior_leg


def write(root, reasons, handoff, day_rows, ev, prior_leg):
    path = root / "chart_data.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    payload.pop("compare", None)   # the four original comparisons are now rows of "reasons"
    payload["reasons"], payload["handoff"], payload["days"], payload["events"] = reasons, handoff, day_rows, ev
    payload["prior_leg"] = prior_leg
    old = root / "chart_tables" / "condition_comparisons.csv"
    if old.exists():
        old.unlink()
    path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    t = root / "chart_tables"
    with open(t / "reason_comparisons.csv", "w", newline="", encoding="utf-8") as f:
        c = csv.writer(f)
        c.writerow(["airport", "key", "category", "reason", "note", "reference_group", "condition_group",
                    "reference_rate", "condition_rate", "reference_n", "condition_n"])
        c.writerows(reasons)
    with open(t / "delay_handoff_grid.csv", "w", newline="", encoding="utf-8") as f:
        c = csv.writer(f)
        c.writerow(["airport", "inbound_arrival_delay", "scheduled_ground_time", "late_rate", "departures"])
        c.writerows(handoff)
    with open(t / "daily_delay_rates.csv", "w", newline="", encoding="utf-8") as f:
        c = csv.writer(f)
        c.writerow(["date", "late_rate", "departed", "cancelled_share", "rank_worst_first", "thunderstorm_or_snow_share"])
        c.writerows(day_rows)
    with open(t / "event_window_outcomes.csv", "w", newline="", encoding="utf-8") as f:
        c = csv.writer(f)
        c.writerow(["event", "start_date", "end_date", "metric", "numerator", "denominator"])
        c.writerows([[n, a, b, "late departure share" if m == "late" else "cancellation share", x, y] for n, a, b, m, x, y in ev])


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("project", type=Path)
    root = p.parse_args().project
    write(root, *build(root))
    print("wrote reasons, handoff, days and events to chart_data.json and chart_tables/")
