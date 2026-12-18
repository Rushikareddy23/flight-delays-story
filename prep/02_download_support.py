"""
Step 2 - Download the supporting datasets.

  * NOAA NCEI Local Climatological Data v2 (hourly weather), 4 hub stations, 2021-2026
  * EIA U.S. Gulf Coast kerosene-type jet fuel spot price, monthly ($/gal)

Run:   python 02_download_support.py
"""
from pathlib import Path

import requests

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
RAW.mkdir(parents=True, exist_ok=True)

STATIONS = {"ORD": "USW00094846", "ATL": "USW00013874",
            "DFW": "USW00003927", "DEN": "USW00003017"}
LCD = "https://www.ncei.noaa.gov/oa/local-climatological-data/v2/access/{y}/LCD_{s}_{y}.csv"
EIA = "https://www.eia.gov/dnav/pet/hist_xls/EER_EPJK_PF4_RGC_DPGm.xls"


def fetch(url, dest):
    if dest.exists():
        print("exists", dest.name)
        return
    r = requests.get(url, timeout=600)
    if r.status_code != 200:
        print("MISSING", r.status_code, url)
        return
    dest.write_bytes(r.content)
    print(f"saved {dest.name} ({len(r.content) / 1e6:.1f} MB)")


if __name__ == "__main__":
    for hub, st in STATIONS.items():
        for y in range(2021, 2027):
            fetch(LCD.format(y=y, s=st), RAW / f"LCD_{hub}_{st}_{y}.csv")
    fetch(EIA, RAW / "eia_jet_fuel_gulf_monthly.xls")
