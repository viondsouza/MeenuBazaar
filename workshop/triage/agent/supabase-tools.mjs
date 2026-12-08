// Session 3 · B — the Supabase tools the agent may use. A tiny MCP server (stdio).
// It gives the agent exactly two tools: read messages, and label one message.
// There is no delete tool and no email tool, so the agent can't do either even if it tried.
import { createInterface } from "node:readline";
import { readMessages, setLabel, CATEGORIES } from "../store.mjs";

const TOOLS = [
  {
    name: "read_messages",
    description: "Read rows from the contact_messages table. Set untagged_only to get only rows with no category yet.",
    inputSchema: { type: "object", properties: { untagged_only: { type: "boolean" } } },
  },
  {
    name: "set_label",
    description: "Set category and urgent on one contact_messages row.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        category: { type: "string", enum: CATEGORIES },
        urgent: { type: "boolean" },
      },
      required: ["id", "category", "urgent"],
    },
  },
];

async function call(name, args) {
  if (name === "read_messages") return readMessages({ untaggedOnly: Boolean(args.untagged_only) });
  if (name === "set_label") return setLabel(args.id, args.category, args.urgent);
  throw new Error(`Unknown tool ${name}`);
}

const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");

createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return; // notifications need no answer
  if (method === "initialize") {
    return send({
      id,
      result: {
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "supabase", version: "1.0.0" },
      },
    });
  }
  if (method === "tools/list") return send({ id, result: { tools: TOOLS } });
  if (method === "tools/call") {
    try {
      const out = await call(params.name, params.arguments ?? {});
      return send({ id, result: { content: [{ type: "text", text: JSON.stringify(out) }] } });
    } catch (e) {
      return send({ id, result: { isError: true, content: [{ type: "text", text: e.message }] } });
    }
  }
  send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
});
