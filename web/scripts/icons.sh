#!/bin/sh
# Renders the PNG app icons from the SVG sources (needs rsvg-convert, e.g. `brew install librsvg`).
set -eu
cd "$(dirname "$0")/.."
rsvg-convert -w 180 -h 180 icons-src/icon-square.svg -o public/icons/apple-touch-icon.png
rsvg-convert -w 512 -h 512 icons-src/icon-square.svg -o public/icons/icon-maskable-512.png
rsvg-convert -w 192 -h 192 public/icons/icon.svg -o public/icons/icon-192.png
rsvg-convert -w 512 -h 512 public/icons/icon.svg -o public/icons/icon-512.png
echo "Icons written to public/icons/"
