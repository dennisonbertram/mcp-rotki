#!/usr/bin/env bash
set -euo pipefail

# Bash + stdio MCP test via newline-delimited JSON.
# This does not require the MCP client SDK.

cd "$(dirname "$0")/.."

REQS=$(cat <<'JSON'
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"bash-stdio","version":"0.0.1"}}}
{"jsonrpc":"2.0","method":"notifications/initialized","params":{}}
{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_prices","arguments":{"assets":["BTC","ETH"]}}}
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"list_transactions","arguments":{"window_days":1}}}
{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"get_portfolio_overview","arguments":{}}}
{"jsonrpc":"2.0","id":6,"method":"resources/read","params":{"uri":"rotki://user/summary"}}
JSON
)

BASE_URL=${ROTKI_MCP_BASE_URL:-http://127.0.0.1:4242/api/1}
ALLOW=${ROTKI_MCP_ALLOW_LOGIN_TOOL:-true}
TIMEOUT=180000

echo "Sending MCP stdio requests..."
(
  printf "%s\n" "$REQS"
  # give the server a moment to flush responses
  sleep 2
) | env ROTKI_MCP_BASE_URL="$BASE_URL" ROTKI_MCP_ALLOW_LOGIN_TOOL="$ALLOW" ROTKI_MCP_TIMEOUT_MS="$TIMEOUT" pnpm exec tsx src/server.ts | sed -n '1,200p'

echo "Done."
