"""Bundle index.html into a single self-contained file by inlining all
external assets (fonts, images, favicon) as base64 data: URIs."""
import base64
import os
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "index.html"
DIST = ROOT / "dist"
DIST.mkdir(exist_ok=True)
OUT = DIST / "index.html"

html = SRC.read_text(encoding="utf-8")

def b64(path: pathlib.Path) -> str:
    return base64.b64encode(path.read_bytes()).decode("ascii")

assets = {
    "./fonts/eb-garamond-regular.woff2":   ("font/woff2",     ROOT / "fonts/eb-garamond-regular.woff2"),
    "./fonts/eb-garamond-italic.woff2":    ("font/woff2",     ROOT / "fonts/eb-garamond-italic.woff2"),
    "./fonts/jetbrains-mono-regular.woff2":("font/woff2",     ROOT / "fonts/jetbrains-mono-regular.woff2"),
    "./agen-v2.png":                       ("image/png",      ROOT / "agen-v2.png"),
}

replacements = 0
for url, (mime, path) in assets.items():
    if not path.exists():
        print(f"WARN missing asset: {path}")
        continue
    data_uri = f"data:{mime};base64,{b64(path)}"
    before = html.count(url)
    html = html.replace(url, data_uri)
    after = html.count(url)
    print(f"  {url:40s} -> inlined ({before - after} replacements, {path.stat().st_size:>7} bytes raw)")
    replacements += before - after

for script_name in ('live-ca.js', 'runway-chart.js', 'workspace-shell.js', 'recent-settlements.js'):
    script_tag = f'<script src="./scripts/{script_name}"></script>'
    if script_tag not in html:
        raise RuntimeError(f'{script_name} reference not found')
    script_source = (ROOT / 'scripts' / script_name).read_text(encoding='utf-8')
    html = html.replace(script_tag, '<script>\n' + script_source + '\n</script>')

html = html.replace('<link rel="stylesheet" href="./workspace.css">', '<style>' + (ROOT / 'workspace.css').read_text(encoding='utf-8') + '</style>')
html = html.replace('<head>', '<head><base href="../">', 1)
OUT.write_text(html, encoding="utf-8")
print()
print(f"total: {replacements} URLs inlined")
print(f"bundled file: {OUT}")
print(f"final size:   {OUT.stat().st_size:,} bytes ({OUT.stat().st_size / 1024:.1f} KB)")
