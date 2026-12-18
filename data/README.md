# Data

Included here:

| File | Rows | Contents |
| --- | --- | --- |
| `weather_hourly_ORD_ATL_DFW_DEN_2021-2026.csv.gz` | 175,111 | NOAA LCD v2 routine hourly reports for the four airport stations (gzip; unzip to `.csv` before running the scripts) |
| `eia_jet_fuel_monthly_2021-09_2026-08.csv` | 60 | Monthly EIA Gulf Coast jet fuel price |

Not included (too large for a GitHub upload; they are in the project zip on the repository's **Releases** page):

| File | Rows | Contents |
| --- | --- | --- |
| `flights_ORD_ATL_DFW_DEN_2021-09_2026-08.parquet` | 6,085,003 | BTS scheduled departures from ORD, ATL, DFW, DEN |
| `aircraft_links_ORD_ATL_DFW_DEN_2021-09_2026-08.parquet` | 5,979,676 | Departures linked by tail number to the aircraft's previous U.S. flight |

Put both files in this folder to run `extra_figures.py` and `audit.py`, or rebuild them with the scripts in `prep/`.
