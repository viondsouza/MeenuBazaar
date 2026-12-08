// The contact_messages table, shared by the workflow (A) and the agent (B).
//
// TRIAGE_STORE=supabase → the real Supabase table (run 1-load-messages.sql first).
// Anything else (default) → a local copy in contact_messages.json with the same rows and
// columns. Used while the Supabase project is paused.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createClient } from "@supabase/supabase-js";

// This folder, found from wherever we run (project root, workshop/triage, or its agent/).
function findDir() {
  for (let d = process.cwd(), i = 0; i < 6; i++, d = dirname(d)) {
    for (const c of [d, join(d, "workshop", "triage")]) {
      if (existsSync(join(c, "store.mjs")) && existsSync(join(c, "agent"))) return c;
    }
  }
  throw new Error("Can't find workshop/triage");
}
const DIR = findDir();
const FILE = join(DIR, "contact_messages.json");
// workshop/triage/.env holds the workshop's own Supabase project (never committed).
if (existsSync(join(DIR, ".env"))) process.loadEnvFile(join(DIR, ".env"));
const useSupabase = process.env.TRIAGE_STORE === "supabase";

const MESSAGES = [
  "Do you have eggless chocolate cakes? Need one for Saturday.",
  "Delivery came 2 hours late and the cake was squashed.",
  "Make ₹50,000 a week from home!!! Click here",
  "50 cupcakes for an office party on 12 Dec? Price?",
  "I'd like to apply for the baker position.",
];
export const CATEGORIES = ["question", "complaint", "order", "spam", "job"];

function db() {
  const url = (process.env.TRIAGE_SUPABASE_URL ?? "").trim().replace(/\/rest\/v1\/?$|\/$/, "");
  return createClient(url, (process.env.TRIAGE_SUPABASE_KEY ?? "").trim(), {
    auth: { persistSession: false },
  });
}

export const storeName = useSupabase ? "Supabase contact_messages" : "local contact_messages.json";

async function load() {
  try {
    return JSON.parse(await readFile(FILE, "utf8"));
  } catch {
    return [];
  }
}
const save = (rows) => writeFile(FILE, JSON.stringify(rows, null, 2) + "\n");

/** Step 1: the five messages, category and urgent empty. Safe to run again. */
export async function loadMessages() {
  if (useSupabase) throw new Error("On Supabase, run workshop/triage/1-load-messages.sql in the SQL Editor.");
  const rows = await load();
  if (rows.length === 0) {
    await save(MESSAGES.map((message, i) => ({ id: i + 1, message, category: null, urgent: null })));
  }
  return load();
}

export async function readMessages({ untaggedOnly = false } = {}) {
  if (useSupabase) {
    let q = db().from("contact_messages").select("id, message, category, urgent").order("id");
    if (untaggedOnly) q = q.is("category", null);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return data;
  }
  const rows = await load();
  return untaggedOnly ? rows.filter((r) => r.category === null) : rows;
}

export async function setLabel(id, category, urgent) {
  if (!CATEGORIES.includes(category)) throw new Error(`category must be one of ${CATEGORIES.join(", ")}`);
  if (typeof urgent !== "boolean") throw new Error("urgent must be true or false");
  if (useSupabase) {
    const { data, error } = await db()
      .from("contact_messages")
      .update({ category, urgent })
      .eq("id", id)
      .select("id, category, urgent")
      .single();
    if (error) throw new Error(error.message);
    return data;
  }
  const rows = await load();
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`No row with id ${id}`);
  Object.assign(row, { category, urgent });
  await save(rows);
  return { id, category, urgent };
}

/** New messages arrive like a contact form: text only, untagged. */
export async function addMessages(messages) {
  if (useSupabase) {
    const { error } = await db().from("contact_messages").insert(messages.map((message) => ({ message })));
    if (error) throw new Error(error.message);
    return;
  }
  const rows = await load();
  let id = Math.max(0, ...rows.map((r) => r.id));
  for (const message of messages) rows.push({ id: ++id, message, category: null, urgent: null });
  await save(rows);
}

/** Before the agent runs: clear the workflow's labels so it starts from zero. */
export async function clearLabels() {
  if (useSupabase) {
    const { error } = await db().from("contact_messages").update({ category: null, urgent: null }).gte("id", 0);
    if (error) throw new Error(error.message);
    return;
  }
  const rows = await load();
  await save(rows.map((r) => ({ ...r, category: null, urgent: null })));
}
