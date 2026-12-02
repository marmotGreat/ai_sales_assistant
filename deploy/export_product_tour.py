"""Export the public tour and its own browser assets to an independent static web root."""

import argparse
from html.parser import HTMLParser
from pathlib import Path
import re
import shutil
from urllib.parse import urljoin, urlsplit


class PageAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        url = attributes.get("src" if tag == "script" else "href") if tag in ("script", "link") else None
        if url and url.startswith("/_next/static/"):
            self.paths.add(urlsplit(url).path)


def export(source: Path, output: Path):
    page = source / "product-tour" / "index.html"
    parser = PageAssets()
    parser.feed(page.read_text(encoding="utf-8"))
    if not any(path.endswith(".js") for path in parser.paths):
        raise ValueError("The tour export is missing its browser entry point")
    paths = parser.paths | {"/nineclaw-logo.webp", "/media/sales-demo.jpg", "/media/sales-demo.mp4"}
    for asset in (source / "media").glob("scenario-[1-5]/*"):
        if asset.is_file() and (asset.suffix in {".mp4", ".vtt"} or asset.name == "poster.jpg"):
            paths.add("/" + asset.relative_to(source).as_posix())
    for css in [path for path in paths if path.endswith(".css")]:
        stylesheet = (source / css.lstrip("/")).read_text(encoding="utf-8")
        for raw in re.findall(r'url\(([^)]+)\)', stylesheet):
            asset = urlsplit(urljoin(css, raw.strip("\"' "))).path
            if asset.startswith("/_next/static/"):
                paths.add(asset)
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        raise ValueError("Choose an empty output directory for the public release")
    for path in sorted(paths):
        relative = path.lstrip("/")
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / relative, target)
    shutil.copyfile(page, output / "index.html")
    print(f"Exported the public guide with {len(paths)} assets.")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output", type=Path)
    cli.add_argument("--source", type=Path, default=Path(__file__).resolve().parents[1] / "frontend" / "out")
    args = cli.parse_args()
    export(args.source, args.output)
