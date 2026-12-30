#!/usr/bin/env bash
set -euo pipefail

# Rebuild the Emerald co-op BPS from pret/pokeemerald source.
# Never writes a ROM into this repository. The clean and patched ROMs stay in a work directory.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${POKEEMERALD_WORKDIR:-/tmp/hoenn-pokeemerald-build}"
COMMIT="d2e25d26edb99e4341377c8c42af1c41e452a635"
RETAIL_SHA1="f3ae088181bf583e55daf962a92bb46f4f1d07b7"

if [[ ! -d "$WORK/.git" ]]; then
  rm -rf "$WORK"
  git clone --depth 1 https://github.com/pret/pokeemerald.git "$WORK"
  git -C "$WORK" fetch --depth 1 origin "$COMMIT"
  git -C "$WORK" checkout "$COMMIT"
fi

if [[ ! -x "$WORK/tools/agbcc/bin/agbcc" ]]; then
  echo "agbcc is required in $WORK/tools/agbcc. Install it with the pret instructions, then rerun." >&2
  exit 2
fi

git -C "$WORK" checkout -- .
git -C "$WORK" clean -fd -e tools/agbcc >/dev/null
for patch in "$ROOT"/patches/pokeemerald/*.patch; do
  patch -d "$WORK" -p1 --forward < "$patch"
done

make -C "$WORK" -j"$(nproc)"
CLEAN_DIR="${POKEEMERALD_CLEAN:-/tmp/hoenn-pokeemerald-clean}"
if [[ ! -f "$CLEAN_DIR/pokeemerald.gba" ]]; then
  echo "Build a clean matching ROM at $CLEAN_DIR/pokeemerald.gba (commit $COMMIT) before creating the BPS." >&2
  exit 2
fi

CLEAN_SHA="$(sha1sum "$CLEAN_DIR/pokeemerald.gba" | awk '{print $1}')"
if [[ "$CLEAN_SHA" != "$RETAIL_SHA1" ]]; then
  echo "Clean ROM SHA1 $CLEAN_SHA does not match retail $RETAIL_SHA1." >&2
  exit 2
fi

python3 "$ROOT/scripts/bps.py" create \
  "$CLEAN_DIR/pokeemerald.gba" \
  "$WORK/pokeemerald.gba" \
  "$ROOT/public/patches/emerald-coop.bps"

python3 "$ROOT/scripts/bps.py" apply \
  "$CLEAN_DIR/pokeemerald.gba" \
  "$ROOT/public/patches/emerald-coop.bps" \
  /tmp/hoenn-patched-check.gba

PATCHED_SHA="$(sha1sum "$WORK/pokeemerald.gba" | awk '{print $1}')"
CHECK_SHA="$(sha1sum /tmp/hoenn-patched-check.gba | awk '{print $1}')"
if [[ "$PATCHED_SHA" != "$CHECK_SHA" ]]; then
  echo "BPS round trip failed." >&2
  exit 1
fi
rm -f /tmp/hoenn-patched-check.gba
echo "Wrote public/patches/emerald-coop.bps"
