"""Build the offline website using the frozen figure values."""
from pathlib import Path
import argparse


def build(source, output):
    template = (source / "site.html").read_text(encoding="utf-8")
    json_text = (source / "chart_data.json").read_text(encoding="utf-8")
    js = (source / "charts.js").read_text(encoding="utf-8")
    article = (source / "article.html").read_text(encoding="utf-8")
    fonts = (source / "fonts.css").read_text(encoding="utf-8")
    html = template.replace("__FONTS__", fonts)
    html = html.replace("__ARTICLE__", article)
    html = html.replace("__CHART_DATA__", json_text.replace("<", "\\u003c"))
    html = html.replace("__CHART_SCRIPT__", js)
    output.write_text(html, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.source, args.output)
