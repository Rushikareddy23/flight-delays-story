"""Export the four story charts as PNG images (final scroll state, all four hubs).

Usage: python export_charts.py <project folder>
Needs Playwright with Chromium (pip install playwright; playwright install chromium).
Writes chart_images/chart1 ... chart4 PNGs from the built website (index.html),
so the images match the interactive charts exactly.
"""
import asyncio
import pathlib
import sys

from playwright.async_api import async_playwright

CHARTS = [  # section id, index of the final story step, output name
    ("s-day", 3, "chart1_late_share_by_hour.png"),
    ("s-causes", 2, "chart2_reported_causes_by_hour.png"),
    ("s-handoff", 3, "chart3_handoff_grid.png"),
    ("s-rank", 2, "chart4_every_reason_ranked.png"),
]


async def main(folder: pathlib.Path) -> None:
    out = folder / "chart_images"
    out.mkdir(exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={"width": 1600, "height": 1000}, device_scale_factor=2)
        await page.goto((folder / "index.html").resolve().as_uri())
        await page.wait_for_timeout(1500)
        for section, step, name in CHARTS:
            steps = await page.query_selector_all(f"#{section} .step")
            await steps[step].evaluate(
                "e => { const r = e.getBoundingClientRect(); window.scrollBy(0, r.top + r.height / 2 - innerHeight / 2); }")
            await page.wait_for_timeout(2500)
            fig = await page.query_selector(f"#{section} .sticky figure")
            box = await fig.bounding_box()
            # extra room on the right for line-end labels that sit outside the plot area
            clip = {"x": box["x"] - 8, "y": box["y"] - 8, "width": min(box["width"] + 140, 1600 - box["x"] + 8),
                    "height": box["height"] + 16}
            await page.screenshot(path=str(out / name), clip=clip)
            print("Wrote", out / name)
        await browser.close()


if __name__ == "__main__":
    asyncio.run(main(pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")))
