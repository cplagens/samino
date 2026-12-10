#!/usr/bin/env python3
"""List UI strings the last build extracted that have no German translation yet.

Usage: scripts/l10n_missing.py [derived-data-dir]   (default: build/dd, as used by check.sh)
Run after a build. Prints one key per line, nothing if all keys are translated.
"""
import glob, json, os, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
dd = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, "build", "dd")
catalog = json.load(open(os.path.join(root, "Samino", "Resources", "Localizable.xcstrings")))["strings"]

keys = set()
for f in glob.glob(os.path.join(dd, "**", "Samino.build", "**", "*.stringsdata"), recursive=True):
    for entries in json.load(open(f)).get("tables", {}).values():
        keys.update(e["key"] for e in entries)

for key in sorted(keys):
    de = catalog.get(key, {}).get("localizations", {}).get("de")
    if not de:
        print(key)
