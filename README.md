# Flight Delays at Four U.S. Hubs

**An interactive data story about why evening flights leave late, built from 6 million U.S. departures.**

**[▶ View the live interactive story](https://rushikareddy23.github.io/flight-delays-story/)** · [Project article (PDF)](Project_Article.pdf) · [Full project download (code + data)](../../releases)

![Opening screen of the data story](images/hero.png)

---

## The question

Evening flights leave late much more often than morning flights, even on clear days. Is it really the weather?

## The answer

At Chicago O’Hare, Atlanta, Dallas/Fort Worth and Denver, the share of departures leaving 15+ minutes late climbs from **10.2% at 6 a.m. to 33.6% at 7 p.m.** (45.8% on summer evenings). Most of that climb is **delay handed from one flight to the next by the same airplane**, not weather.

## Key findings

| Finding | Evidence |
| --- | --- |
| Delays build up through the day | 10.2% late at 6 a.m. → 33.6% at 7 p.m., even though 8 a.m. has more flights than 7 p.m. |
| By evening, airlines’ top reported cause is a late-arriving plane | 1.3 → 10.7 minutes of delay per flight from 5 a.m. to 7 p.m. |
| A late plane with a short turnaround almost always leaves late | Plane 30–59 min late with 30–44 min on the ground: **99.3%** late; with 2+ hours: **17.3%** (calm days only) |
| On a calm day, a late plane matters more than a thunderstorm | Late incoming plane: 14 → **72** late flights per 100; thunderstorm: 23 → **65** |
| Some common beliefs fail | Crowded departure slots, regional airlines and the day before Thanksgiving all have *fewer* late departures |
| Why evenings suffer | 88.2% of 7 p.m. departures use a plane that already flew that day, against 13.7% at 6 a.m. |

**Takeaway:** fly early, and watch the plane as well as the sky.

---

## The four charts

| | Chart | What it shows |
| --- | --- | --- |
| 1 | ![Chart 1](chart_images/chart1_late_share_by_hour.png) | **When:** share of late departures by hour, summer vs rest of year, with a “your departure time” slider |
| 2 | ![Chart 2](chart_images/chart2_reported_causes_by_hour.png) | **Why (airline view):** reported delay minutes per flight by hour for the five official causes |
| 3 | ![Chart 3](chart_images/chart3_handoff_grid.png) | **How:** late share by the plane’s arrival delay × scheduled ground time, calm days only |
| 4 | ![Chart 4](chart_images/chart4_every_reason_ranked.png) | **Which:** 21 reasons, each shown as late flights out of 100, normally and with the reason |

All four charts are **scroll-driven**: each caption that reaches the middle of the screen updates the chart. Every chart also has an **airport filter** (the captions rewrite themselves for the chosen airport), hover tooltips, and a data table.

---

## What I built

- **Data pipeline (Python):** downloaded and cleaned 6,085,003 BTS departures; joined NOAA hourly weather across four time zones; **linked 5,979,676 departures by aircraft tail number** to each plane’s previous U.S. flight to measure delay propagation.
- **Analysis:** late rates by hour, season and airport; calm-day filtering to remove weather; 21 reasons each compared against a matched reference group.
- **Interactive front end (JavaScript / D3.js):** scrollytelling, airport filters that regenerate the narrative text from the data, view buttons, tooltips, responsive layout for phones.
- **Testing:** `audit.py` recomputes and verifies **all 3,099 plotted values** against the data.
- **Automation:** Playwright scripts export the chart images and print the project article to PDF.
- **Accessibility:** colour-blind-safe palette, values printed as text, data tables for every chart, keyboard focus, reduced-motion support.

**Tech stack:** Python · pandas · NumPy · PyArrow · Parquet · JavaScript · D3.js · HTML · CSS · Playwright

---

## Data sources

- **U.S. Bureau of Transportation Statistics**, Reporting Carrier On-Time Performance, September 2021 – August 2026
- **NOAA Local Climatological Data (LCD) v2**, routine hourly reports for the four airport stations
- **U.S. Energy Information Administration**, Gulf Coast jet fuel spot price (tested; no relationship with delays)

Definitions: a departure is **late** when it leaves 15+ minutes after schedule; cancelled flights are excluded from late rates. A **calm** departure has no weather reported in the 90 minutes before departure, no thunderstorm or snow in the previous 12 hours, and wind under 20 mph.

---

## Project structure

| Path | What it is |
| --- | --- |
| `index.html` | The interactive story (self-contained; runs offline in any browser) |
| `Project_Article.pdf` | Project article: data, method, encoding choices, limitations |
| `prep/` | Download, clean, weather join and aircraft-linking scripts |
| `extra_figures.py` | Computes the chart data from the prepared extracts |
| `charts.js`, `site.html`, `article.html`, `fonts.css` | Source of the website |
| `build.py` | Assembles the sources into one HTML file |
| `audit.py` | Recomputes and checks every plotted value |
| `export_charts.py`, `make_pdf.py` | Export chart images and the article PDF |
| `chart_data.json`, `chart_tables/` | Chart data (JSON and one CSV per chart) |
| `data/` | Weather and fuel extracts (the two large flight files are in the [Release download](../../releases)) |
| `chart_images/`, `images/` | The four chart images (from `export_charts.py`) and the README screenshot |

## Run it locally

```bash
pip install pandas numpy pyarrow playwright
python -m playwright install chromium

python build.py . index.html          # rebuild the website (index.html)
python export_charts.py .             # save the four charts as PNG images
python make_pdf.py .                  # print the project article
# with the two flight files from the Release placed in data/:
python extra_figures.py .             # recompute the chart data
python audit.py .                     # verify all 3,099 plotted values
```

---

## Limitations

Four large hubs only; comparisons are descriptive, not causal. BTS groups crew, maintenance and gate problems together as “airline operations”, and routine weather is filed under the air-traffic-system cause.

## AI use

I used Claude (Anthropic) to help gather the data and with the analysis and website code, and ChatGPT (OpenAI) to review sources and citations. I reviewed every output myself and verified all data and results.

---

**Rushikareddy Gaddam** · M.S. Computer Science (graduating December 2026)
Final project, DSA 5200 Narrative Data Visualization
