// Live test: input → run → output, in one take.
//   node live.mjs                  uses new-messages.txt (one message per line)
//   node live.mjs probe.txt        any other file of messages
// 1. INPUT  adds the messages to contact_messages, untagged, like a contact form would.
// 2. RUN    starts the agent (claude -p) and prints every tool call as it happens.
// 3. OUTPUT reads the table back and shows the labels the agent saved.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { addMessages, readMessages, storeName } from "./store.mjs";

const CLAUDE =
  process.env.CLAUDE_BIN ??
  "/Users/vion/Library/Application Support/Claude/claude-code/2.1.334/0a42002829ef/claude.app/Contents/MacOS/claude";
const MODEL = process.env.TRIAGE_MODEL ?? "haiku";
const file = process.argv[2] ?? "new-messages.txt";

const c = (n, s) => `\x1b[${n}m${s}\x1b[0m`;
const bold = (s) => c(1, s), dim = (s) => c(2, s), teal = (s) => c(36, s), pink = (s) => c(35, s), red = (s) => c(31, s);
const COLOR = { question: 34, complaint: 31, order: 32, spam: 33, job: 93 };
const label = (cat, urgent) => (cat ? c(COLOR[cat] ?? 0, cat.padEnd(9)) : dim("—".padEnd(9))) + (urgent ? red("  URGENT") : "");

// ── 1. INPUT ────────────────────────────────────────────────────────────────
const messages = readFileSync(file, "utf8").split("\n").map((l) => l.trim()).filter(Boolean);
const before = Math.max(0, ...(await readMessages()).map((r) => r.id));
console.log(`\n${bold("1 · INPUT")}  ${dim(`${messages.length} new messages → ${storeName}`)}`);
await addMessages(messages);
messages.forEach((m) => console.log(`  ${dim("+")} ${m}`));

// ── 2. RUN ──────────────────────────────────────────────────────────────────
console.log(`\n${bold("2 · RUN")}  ${dim(`claude -p "Triage every untagged message"  (model: ${MODEL})`)}`);
const started = Date.now();
const agent = spawn(
  CLAUDE,
  ["-p", "Triage every untagged message", "--model", MODEL,
   "--mcp-config", ".mcp.json", "--strict-mcp-config", "--tools", "",
   "--allowedTools", "mcp__supabase__read_messages,mcp__supabase__set_label",
   "--output-format", "stream-json", "--verbose", "--no-session-persistence"],
  { cwd: new URL("./agent/", import.meta.url), stdio: ["ignore", "pipe", "inherit"] },
);
let buf = "", result = null, calls = 0;
agent.stdout.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const ev = JSON.parse(line);
    if (ev.type === "assistant") {
      for (const part of ev.message.content) {
        if (part.type === "tool_use") {
          calls++;
          const t = ((Date.now() - started) / 1000).toFixed(1).padStart(5);
          const name = part.name.replace("mcp__supabase__", "");
          const a = part.input;
          const args = name === "set_label" ? `#${a.id} → ${label(a.category, a.urgent)}` : dim(JSON.stringify(a));
          console.log(`  ${dim(t + "s")}  ${pink("tool")} ${bold(name)} ${args}`);
        }
      }
    }
    if (ev.type === "result") result = ev;
  }
});
await new Promise((ok) => agent.on("close", ok));
if (!result || result.is_error) {
  console.log(red(`\nThe agent stopped: ${result?.result ?? "no result"}`));
  process.exit(1);
}

// ── 3. OUTPUT ───────────────────────────────────────────────────────────────
const rows = (await readMessages()).filter((r) => r.id > before);
console.log(`\n${bold("3 · OUTPUT")}  ${dim("read back from contact_messages")}`);
for (const r of rows) console.log(`  ${dim(("#" + r.id).padStart(4))}  ${label(r.category, r.urgent).padEnd(30)}  ${r.message}`);
const left = rows.filter((r) => r.category === null).length;
const u = result.usage;
const tokens = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens + u.output_tokens;
console.log(
  `\n  ${teal(`${(result.duration_ms / 1000).toFixed(1)} s`)}  ·  ${teal(`${calls} tool calls`)}  ·  ` +
    `${teal(`${(tokens / 1000).toFixed(1)}k tokens`)}  ·  ${teal(`$${result.total_cost_usd.toFixed(4)}`)}` +
    (left ? red(`  ·  ${left} left untagged`) : ""),
);
console.log(`\n${bold("Agent's report")}\n${result.result}\n`);
