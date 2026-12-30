#!/usr/bin/env bash
# Azure Linux Node startup helper. Prefer the App Service startup command: npm start
set -euo pipefail
cd "$(dirname "$0")"
exec npm start
