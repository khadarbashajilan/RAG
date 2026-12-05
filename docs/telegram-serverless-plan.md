# Plan: Stoic bot on Telegram Serverless

Status: **plan only, nothing built yet** (written 2026-12-05)

## Goal

Run the Stoic mentor as a Telegram bot on [Telegram Serverless](https://core.telegram.org/bots/serverless).
The Python app stays as it is.

## Platform facts (from the docs)

| Topic | What the docs say |
|---|---|
| Language | JavaScript ES modules only, no npm packages |
| Imports | Only `sdk` and your own modules, relative paths ending in `.js` |
| Entry points | One file per update type in `tgcloud/handlers/` |
| Database | Built-in SQLite, no foreign keys, all calls async |
| Outbound HTTP | `fetch` from `sdk`, response capped at 30 MB |
| Deploy | `npx tgcloud push`; schema changes need `npx tgcloud migrate` |
| Testing | `npx tgcloud run` executes local code on the platform without deploying |
| Local tools | Node.js 18+ for the CLI |

Not found in the sections read and searched: execution time limit, memory limit, pricing,
a secrets store for bot code, and any restriction on which hosts `fetch` may call.
Phase 0 tests what can be tested.

## Assumptions

- The bot is for the owner only.
- The Pinecone index `meditations-mistral` is already populated.
- Ingest stays in Python (`uv run stoic-rag-ingest`).

## Message flow

```text
Telegram message
  -> owner check and duplicate-update check
  -> command? handle it and stop
  -> Mistral embedding of the message
  -> Pinecone query (6 candidates)
  -> MMR picks 3
  -> Gemini: system prompt + passages + recent history + message
  -> save the exchange
  -> send reply
```

## Layout

```text
telegram/
└─ tgcloud/
   ├─ handlers/message.js   # entry point and command routing
   ├─ schema.js             # database tables
   └─ lib/
      ├─ config.js          # settings, model list, owner ID
      ├─ secrets.js         # API keys (git-ignored)
      ├─ prompt.js          # system prompt, ported from prompts.py
      ├─ retrieval.js       # Mistral and Pinecone calls
      ├─ mmr.js             # MMR selection (no sdk import, testable locally)
      ├─ gemini.js          # reply generation and model rotation
      ├─ history.js         # per-chat memory
      └─ text.js            # message splitting (no sdk import, testable locally)
```

## Python to JavaScript

| Python | Telegram version |
|---|---|
| `cli.py` | `handlers/message.js` |
| `config.py` | `lib/config.js`, `lib/secrets.js` |
| `prompts.py` | `lib/prompt.js` |
| `retrieval.py` | `lib/retrieval.js`, `lib/mmr.js` |
| `models.py`, `session.py` | `lib/gemini.js` |
| `memory.py` | `lib/history.js`, `schema.js` |
| `agent.py` | Removed; the handler runs a fixed pipeline |
| `query.py` | Dropped; the prompt handles off-topic questions |
| `ingest.py` | Not ported |

## External calls

| Service | Call | Notes |
|---|---|---|
| Mistral | `POST https://api.mistral.ai/v1/embeddings` | Model `mistral-embed`, same as ingest |
| Pinecone | `POST https://<index-host>/query` | `topK: 6`, include values and metadata; copy the host from the Pinecone console into `config.js` |
| Gemini | `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` | Keep the rules from `models.py`: `thinkingLevel` only on 3+, no `temperature` on `lite` |

Chunk text should be in the `text` metadata field (the LangChain default). Confirm in phase 0.

## Database tables

| Table | Columns | Purpose |
|---|---|---|
| `history` | id, chat_id, role, content, created_at | Conversation memory |
| `settings` | chat_id, model | Chosen model |
| `spent_models` | model, pacific_date | Daily quota used up |
| `updates` | update_id, created_at | Skip repeat deliveries |

## Commands

| Command | Effect |
|---|---|
| `/start`, `/help` | Intro and command list |
| `/clear` | Delete this chat's history |
| `/models` | List models, mark current and spent |
| `/model 2` | Switch model by number or name |

## Behaviour changes

- **One Gemini call per turn.** Search always runs, instead of the agent deciding. Saves quota, but greetings get searched too.
- **Memory is the last 10 messages.** No summarisation in the first version.
- **No long waits.** On a daily quota error, mark the model spent and try the next. On a short rate limit, ask the user to retry.
- **Plain text replies**, split at 4096 characters. A "typing" indicator shows while working.
- **Daily vs. per-minute quota** must be told apart using a real error body. The markers in `session.py` may be too broad.

## Security

- Only the owner's Telegram user ID gets answers.
- `lib/secrets.js` is git-ignored, but it is still **uploaded to Telegram** on deploy. Use separate API keys for this bot so they can be revoked on their own.
- Never log keys with `console.*`.
- The CLI token is entered through `npx tgcloud login` and kept in `.tgcloud/` (git-ignored).

## Phases

| Phase | Work | Done when |
|---|---|---|
| 0. Test | Scaffold, add keys, call all three APIs once and time it | All respond through `npx tgcloud run` |
| 1. Core | Retrieval, MMR, Gemini reply | A question gets a grounded answer |
| 2. Memory | Tables, history, `/clear` | Follow-up questions work |
| 3. Robustness | Rotation, commands, owner check, duplicate guard, error replies, local tests for `mmr.js` and `text.js` | Failures give a readable message |
| 4. Deploy | `push`, `migrate`, try on a phone | The bot answers in Telegram |

**Fallback:** if phase 0 hits time limits or blocked hosts, host the Python app elsewhere and add a Telegram front end that calls `ChatSession.ask()`.

## Owner's setup steps

1. Create the bot in @BotFather and turn on **Serverless**.
2. Scaffold: `npm create @tgcloud/bot telegram`
3. In `telegram/`, run `npx tgcloud login` with the CLI access token.
4. Put the API keys in `tgcloud/lib/secrets.js` and add that file to `.gitignore` before the first commit.
5. Provide the numeric Telegram user ID (or log it during testing).

## Open questions

- Owner only, or public? A public bot needs per-user limits.
- Is summarisation of older messages needed later?
- What does the platform cost, and what are its limits?
