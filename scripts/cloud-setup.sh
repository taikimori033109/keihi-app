#!/usr/bin/env bash
# ============================================================
# Claude Code on the web(クラウド)でセッションが始まったときの準備
#   .claude/settings.json の SessionStart フックから呼ばれる
#   クラウド(CLAUDE_CODE_REMOTE=true)のときだけ、pnpm を用意して依存を入れる。ローカル(DevStation など)では何もしない
# ============================================================
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/..}"

# package.json の packageManager(pnpm の版)に合わせる
if command -v corepack >/dev/null 2>&1; then
  corepack enable >/dev/null 2>&1 || true
fi
if ! command -v pnpm >/dev/null 2>&1; then
  npm install -g "$(node -p "require('./package.json').packageManager")" >/dev/null
fi

pnpm install --frozen-lockfile
