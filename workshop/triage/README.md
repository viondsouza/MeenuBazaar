# Inbox triage agent

An AI agent that sorts a small bakery's contact-form messages. For every new message it
saves a **category** (question, complaint, order, spam or job) and an **urgent** flag in
Supabase, then reports which ones need a reply today.

**Who it's for:** a small shop owner with one inbox and no time. Instead of reading every
message, they open the table and see the urgent complaint at the top and spam already set aside.

Built in Session 3 ("Your first agent") of Applied AI with Parth & Param, for the
workshop's sample bakery, Crumb & Co.

## How the parts connect

```
contact form ──insert──▶  Supabase table: contact_messages
                          (id, message, category, urgent)
                                   ▲            │
                       set_label   │            │  read_messages
                                   │            ▼
                    tools server: agent/supabase-tools.mjs   (2 tools only)
                                   ▲
                                   │  MCP (stdio)
                    claude -p "Triage every untagged message"
                    job description: agent/CLAUDE.md
```

| Part | File | What it does |
|---|---|---|
| Table and access | `1-load-messages.sql`, `2-contact-form.sql` | Creates `contact_messages` and loads the 5 workshop messages. The public key can add a message, read rows and change only `category` and `urgent`. It can't delete anything. |
| Job description | `agent/CLAUDE.md` | What the agent is for, what each category means, what counts as urgent, and its limits: never delete a row, never email anyone. |
| Tools | `agent/supabase-tools.mjs` | A small MCP server with `read_messages` and `set_label`. There's no delete or email tool, so the agent can't do either. |
| Store | `store.mjs` | The one place that talks to Supabase, shared by the agent and the workflow. |
| Live test | `live.mjs` | Adds new messages, runs the agent, prints every tool call as it happens, and reads the labels back. |
| Workflow (for comparison) | `../../app/api/triage/route.ts` | The same job as fixed code: one model call per message, and the code saves the label. |

## Run it

```bash
npm run live                                   # uses new-messages.txt
cd workshop/triage && node live.mjs probe.txt  # any file, one message per line
```

You need Node 20+, a signed-in Claude Code CLI, and `workshop/triage/.env` with
`TRIAGE_STORE=supabase`, `TRIAGE_SUPABASE_URL` and `TRIAGE_SUPABASE_KEY` (the publishable key).
The `.env` file is not in the repo.

## Results

Workflow (A) vs agent (B), same 5 messages, two runs each, Claude Haiku:

| | Right (of 5) | Same twice? | Time | Tokens | Cost |
|---|---|---|---|---|---|
| A · Workflow | 5 | Yes | 31.2 s | 7.2k | $0.0016 |
| B · Agent, categories not defined | 4 | Yes | 9.5 s | 26.5k | $0.0021 |
| B · Agent, categories defined | 5 | Labels yes, route no | 8.1 s | 19.9k | $0.0013 |

Before the category definitions were added, the agent labelled "50 cupcakes… Price?" as a question.
The raw runs are in `runs/`.

## Known faults

1. **Rush orders aren't urgent.** "2 kg black forest by tomorrow evening" was labelled order, not urgent.
   The urgent rule only covers orders that have *already gone wrong*, and the agent isn't told today's date.
   *Fix:* also call it urgent when the customer needs something within 48 hours, and pass today's date in the prompt.
2. **One label per message.** "Can I order the same for 20 people… and do you deliver to Andheri?" became
   `order`, so the delivery question is lost. *Fix:* add a `needs_reply_about` column, a list the agent fills
   with every question it finds, so nothing gets dropped.

See `runs/probe-run.txt` for the run that showed both.
