#!/usr/bin/env python3
"""Gera os pacotes do AutoLurk para cada família de navegador.

Um código só, dois pacotes:

- chromium: Chrome, Edge, Brave, Opera, Opera GX, Vivaldi, Arc e
  qualquer outro baseado em Chromium (Manifest V3 + service worker).
- firefox: Firefox e derivados (Zen, Waterfox, LibreWolf...), com
  background scripts e o ID do Gecko que o Firefox exige.

O Safari não entra aqui: ele exige converter o pacote com o Xcode num
Mac (veja docs/SAFARI.md).

Uso:  python3 tools/build.py [pasta-de-saida]
"""
import json
import pathlib
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILES = [
    "background.js", "content.js", "logic.js", "quality.js",
    "options.html", "options.css", "options.js", "README.md",
    "docs/INSTALACAO.md", "docs/SAFARI.md",
    "icons/icon16.png", "icons/icon48.png", "icons/icon128.png", "icons/avatar-gabriel.png", "icons/logo.png",
]


def manifest_chromium(base):
    return dict(base)


def manifest_firefox(base):
    m = dict(base)
    # Firefox não usa service worker: carrega os scripts em ordem.
    m["background"] = {"scripts": ["logic.js", "background.js"]}
    for cs in m.get("content_scripts", []):
        cs.pop("world", None)
    m["browser_specific_settings"] = {
        "gecko": {
            "id": "autolurk@gabrielmichell.github.io",
            "strict_min_version": "115.0",
            "data_collection_permissions": {"required": ["none"]},
        }
    }
    return m


def build(out_dir):
    base = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    version = base["version"]
    out_dir.mkdir(parents=True, exist_ok=True)
    made = []
    for name, make in (("chromium", manifest_chromium),
                       ("firefox", manifest_firefox)):
        manifest = make(base)
        zip_path = out_dir / f"autolurk-v{version}-{name}.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("autolurk/manifest.json",
                       json.dumps(manifest, ensure_ascii=False, indent=2))
            for rel in FILES:
                z.write(ROOT / rel, f"autolurk/{rel}")
        made.append(zip_path)
        print("gerado:", zip_path)
    return made


if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist"
    build(out)
