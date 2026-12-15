#!/bin/bash
# The gate: nothing goes live until the suite passes. Run this instead of `git push`.
set -e
cd "$(dirname "$0")/.."
echo "running the suite before the push…"
node tests/run.mjs
echo ""
echo "the suite passed — pushing to main"
git fetch -q origin
git push origin HEAD:main
