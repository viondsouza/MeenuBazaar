import { execFile } from "node:child_process";
import { promisify } from "node:util";
// Plain JS helper, shared with the agent's tools.
import { readMessages, setLabel, CATEGORIES, storeName } from "../../../workshop/triage/store.mjs";

// Session 3 · A — THE WORKFLOW: one model call per message.
// The code writes every step (read rows → ask the model → save the label).
// The model only fills in the label: no tools, one JSON answer, nothing else.
// Run it with:  curl -X POST localhost:3000/api/triage
//
// The model is Claude (Haiku), the same family the agent in B uses, called through the
// Claude Code CLI so no extra API key is needed. Workshop demo: runs on your Mac only.

const run = promisify(execFile);
const CLAUDE =
  process.env.CLAUDE_BIN ??
  "/Users/vion/Library/Application Support/Claude/claude-code/2.1.334/0a42002829ef/claude.app/Contents/MacOS/claude";
const MODEL = "haiku";

const PROMPT = `You sort messages sent to Crumb & Co., a small bakery, through its website contact form.

Pick exactly one category:
- question: asking about products, ingredients, opening hours or availability
- complaint: unhappy about an order, delivery, product or service
- order: wants to buy something specific, asks for a quote or price for a quantity
- spam: ads, scams, get-rich-quick offers, links, anything not from a real customer or applicant
- job: applying for work or asking about jobs

urgent is true only when the bakery should reply today because a customer's order has
already gone wrong (late, damaged, wrong, missing). Everything else is false.`;

const SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    category: { type: "string", enum: CATEGORIES },
    urgent: { type: "boolean" },
  },
  required: ["category", "urgent"],
  additionalProperties: false,
});

type Row = { id: number; message: string; category: string | null; urgent: boolean | null };

async function label(message: string) {
  const { stdout } = await run(
    CLAUDE,
    ["-p", message, "--model", MODEL, "--system-prompt", PROMPT, "--tools", "", "--json-schema", SCHEMA,
     "--output-format", "json", "--no-session-persistence", "--strict-mcp-config"],
    { cwd: "/tmp", maxBuffer: 1 << 22 },
  );
  const out = JSON.parse(stdout);
  if (out.is_error) throw new Error(out.result);
  const answer = out.structured_output ?? JSON.parse(out.result);
  const u = out.usage ?? {};
  return {
    category: answer.category as string,
    urgent: answer.urgent as boolean,
    input: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    output: u.output_tokens ?? 0,
    cost: out.total_cost_usd ?? 0,
  };
}

export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Workshop demo: runs on your Mac only (npm run dev)." }, { status: 403 });
  }
  try {
    // Step 1 (code): read every message.
    const rows = (await readMessages()) as Row[];
    const started = Date.now();
    let input = 0, output = 0, cost = 0;
    const results = [];

    for (const row of rows) {
      // Step 2 (model): ONE call per message.
      const l = await label(row.message);
      input += l.input;
      output += l.output;
      cost += l.cost;

      // Step 3 (code): save the label.
      await setLabel(row.id, l.category, l.urgent);
      results.push({
        id: row.id,
        message: row.message,
        category: l.category,
        urgent: l.urgent,
        changed: row.category !== null && (row.category !== l.category || row.urgent !== l.urgent),
      });
    }

    return Response.json({
      store: storeName,
      model: `claude ${MODEL}`,
      calls: rows.length,
      seconds: (Date.now() - started) / 1000,
      tokens: { input, output },
      cost_usd: cost,
      results,
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
