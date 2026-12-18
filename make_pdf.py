"""Print the project article to Project_Article.pdf (US Letter).

Usage: python make_pdf.py <project folder>
Needs Playwright with Chromium (pip install playwright; playwright install chromium).
Uses the built page so the article, fonts and styles match the website exactly.
"""
import asyncio
import pathlib
import sys

from playwright.async_api import async_playwright

HEADER = """
<h1>Flight Delays at Four U.S. Hubs</h1>
<p class="who"><strong>Project article.</strong> Rushikareddy Gaddam, DSA 5200 Narrative Data Visualization,
CRN 11956, December 2026.<br>Narrative website: <code>index.html</code>
(open in any browser; runs offline).</p>
"""

CSS = """
@page { size: Letter; margin: 0.7in 0.75in; }
html, body { background: #fff !important; }
body { margin: 0; }
.print { max-width: none; }
.print h1 { font: 400 34px/1.1 var(--serif); margin: 0 0 10px; color: var(--ink); }
.print .who { font: 400 12.5px/1.5 var(--sans); color: var(--ink-2); margin: 0 0 6px; }
.print .who strong { color: var(--ink); }
.print.art { font-size: 12.5px; line-height: 1.55; }
.print.art h3 { font-size: 15px; border-top: 1px solid var(--rule); padding-top: 12px; margin: 22px 0 8px;
                break-after: avoid; }
.print.art table { font-size: 10.5px; }
.print.art tr { break-inside: avoid; }
.print.art .table-scroll { overflow: visible; }
"""


async def main(folder: pathlib.Path) -> None:
    page_path = folder / "index.html"
    out = folder / "Project_Article.pdf"
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        await page.goto(page_path.resolve().as_uri())
        await page.evaluate(
            """([header, css]) => {
                const art = document.querySelector('#methods .art');
                const doc = document.createElement('main');
                doc.className = 'print art';
                doc.innerHTML = header + art.innerHTML;
                // the article only: the chart data tables are already in chart_tables/ and on the website
                doc.querySelectorAll('details.data').forEach(d => d.remove());
                [...doc.querySelectorAll('h3')].filter(h => h.textContent.trim() === 'Chart data').forEach(h => {
                    let n = h.nextElementSibling;
                    while (n && n.tagName === 'P' && !n.textContent.trim()) { const m = n.nextElementSibling; n.remove(); n = m; }
                    h.remove();
                });
                document.body.replaceChildren(doc);
                const style = document.createElement('style');
                style.textContent = css;
                document.head.appendChild(style);
                document.title = 'Flight Delays at Four U.S. Hubs: project article';
            }""",
            [HEADER, CSS],
        )
        await page.evaluate("document.fonts.ready")
        await page.pdf(path=str(out), format="Letter", print_background=True, prefer_css_page_size=True)
        await browser.close()
    print("Wrote", out)


if __name__ == "__main__":
    asyncio.run(main(pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")))
