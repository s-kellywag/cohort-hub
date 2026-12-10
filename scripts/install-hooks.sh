#!/bin/sh
# Point git at the tracked hooks directory so the pre-push gate is active.
# Run once after cloning:  sh scripts/install-hooks.sh
set -e

git config core.hooksPath scripts/hooks
chmod +x scripts/hooks/* 2>/dev/null || true

echo "✓ git hooks installed (core.hooksPath = scripts/hooks)"
echo "  pre-push now runs: lint + typecheck + test"
