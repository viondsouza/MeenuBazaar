#!/bin/bash
# Session 3 · runs all four steps and saves the results in runs/.
# Needs: npm run dev running (for /api/triage), and the claude CLI signed in.
set -e
cd "$(dirname "$0")"
CLAUDE="${CLAUDE_BIN:-/Users/vion/Library/Application Support/Claude/claude-code/2.1.334/0a42002829ef/claude.app/Contents/MacOS/claude}"
mkdir -p runs

echo "Step 1 · load the five messages"
node -e 'import("./store.mjs").then(s => s.readMessages()).then(r => console.log(" ", r.length, "rows in contact_messages"))'

echo "Step 2 · A, the workflow, run twice"
for i in 1 2; do
  curl -s -X POST localhost:3000/api/triage > "runs/workflow-run$i.json"
  node -e 'const r=require("./runs/workflow-run'$i'.json"); if(r.error) {console.error(r.error); process.exit(1)}; console.log(`  run '$i': ${r.seconds}s`, r.results.map(x=>x.category+(x.urgent?"!":"")).join(" "))'
done

echo "Step 3 · B, the agent (labels cleared first)"
for i in 1 2; do
  node -e 'import("./store.mjs").then(s => s.clearLabels())'
  (cd agent && "$CLAUDE" -p "Triage every untagged message" \
     --model haiku --mcp-config .mcp.json --strict-mcp-config --tools "" \
     --allowedTools "mcp__supabase__read_messages,mcp__supabase__set_label" \
     --output-format stream-json --verbose --no-session-persistence) > "runs/agent-run$i.jsonl"
  node -e 'import("./store.mjs").then(async s => require("fs").writeFileSync("runs/agent-run'$i'-labels.json", JSON.stringify(await s.readMessages(), null, 2)))'
  echo "  run $i done"
done
echo "Saved in workshop/triage/runs/"
