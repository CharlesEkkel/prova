# Local developer workflow. Run `just` to list recipes. Needs `just` and pnpm.
# Recipes call the pnpm scripts, which stay the source of truth for CI.

set shell := ["bash", "-euo", "pipefail", "-c"]

# List the available recipes.
default:
    @just --list

# One-time setup after cloning: install dependencies and the Playwright browser.
setup:
    pnpm install
    pnpm exec playwright install chromium

# Run the app and its backend, at http://localhost:5173. Sign in without Google at /dev/sign-in?email=you@example.test.
dev:
    pnpm dev

# Add sample Pieces, tracks, Scores and Performances to the local choir. Needs `just dev` running, and ffmpeg.
sample:
    pnpm sample

# Empty the local choir: its database, its files and every session. Stop `just dev` first.
db-reset:
    rm -rf .cloudflare/backend

# Lint, Prettier check and type checks (no tests).
check:
    pnpm lint
    pnpm format:check
    pnpm typecheck

# Auto-fix formatting and fixable lint problems.
fix:
    pnpm format
    pnpm exec eslint . --fix

# Play-through resolver tests (pure, no services needed).
test-resolver:
    pnpm test:resolver

# The backend's tests: its rules on Node, and its Cloudflare host in Cloudflare's local runtime. No services needed.
test-backend:
    pnpm test:backend

# Playwright browser tests at phone and desktop viewports, each run on an empty choir of its own.
test-e2e:
    pnpm test:e2e

# Every test seam.
test: test-resolver test-backend test-e2e

audit:
    pnpm audit --prod --audit-level=high

# Same checks CI runs, in the same spirit: run this before pushing.
preflight: check test audit
    @echo "preflight passed"

# Report the built client bundle size.
bundle-size:
    pnpm build
    pnpm bundle-size
