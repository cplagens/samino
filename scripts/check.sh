#!/bin/bash
# Build, run unit tests and list missing German translations. Prints a short summary only.
# Full log: build/check.log. Usage: scripts/check.sh [simulator name]
set -u
cd "$(dirname "$0")/.."
SIM="${1:-iPhone 18 Pro}"
mkdir -p build
LOG=build/check.log

xcodebuild -project Samino.xcodeproj -scheme Samino \
  -destination "platform=iOS Simulator,name=$SIM" \
  -derivedDataPath build/dd test >"$LOG" 2>&1
STATUS=$?

grep -E "(error|warning): " "$LOG" | grep -v appintentsmetadataprocessor | sed "s|$PWD/||" | sort -u | head -30
PASSED=$(grep -c "' passed on" "$LOG")
FAILED=$(grep -E "' failed on" "$LOG" | sed -E "s/^Test case '([^']+)'.*/  FAILED \1/" | sort -u)
[ -n "$FAILED" ] && echo "$FAILED"
MISSING=$(python3 scripts/l10n_missing.py build/dd)
[ -n "$MISSING" ] && { echo "Missing German translations:"; echo "$MISSING" | sed 's/^/  /'; }

if [ $STATUS -eq 0 ]; then
  echo "OK – build + $PASSED tests passed"
else
  echo "FAILED (exit $STATUS) – $PASSED tests passed, see $LOG"
fi
exit $STATUS
