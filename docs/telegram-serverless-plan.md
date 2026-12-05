# Plan: Stoic bot on Telegram Serverless

Status: **built and tested locally; not yet run on Telegram** (2026-12-05).
Where this plan and the code differ, see [the technical design](telegram-technical-design.md).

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

- The bot is for the owner only (decided).
- The Pinecone index `meditations-gemini` is already populated.
- Ingest stays in Python (`uv run stoic-rag-ingest`).

## Message flow

```text
Telegram message
  -> owner check and duplicate-update check
  -> command? handle it and stop
  -> Gemini embedding (a short follow-up is embedded with the previous message)
  -> Pinecone query (6 candidates)
  -> MMR picks 3
  -> Gemini: system prompt + summary + unsummarised history + passages + message
  -> save the exchange
  -> send reply
  -> summarise older messages if due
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
      ├─ retrieval.js       # embedding and Pinecone calls
      ├─ mmr.js             # MMR selection (no sdk import, testable locally)
      ├─ gemini.js          # reply generation and model rotation
      ├─ history.js         # history and running summary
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
| Gemini embeddings | `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent` | 1024 dimensions, same model as ingest |
| Pinecone | `POST https://<index-host>/query` | `topK: 6`, include values and metadata; copy the host from the Pinecone console into `config.js` |
| Gemini | `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` | Keep the rules from `models.py`: `thinkingLevel` only on 3+, no `temperature` on `lite` |

Chunk text should be in the `text` metadata field (the LangChain default). Confirm in phase 0.

## Models

Gemini free tier only. Replies and summaries use the same model. Embeddings use `gemini-embedding-2` (Mistral was dropped: its API now needs a paid plan).

| Order | Model | Note |
|---|---|---|
| 1 | `gemini-3.5-flash-lite` | Default; third-party sources report about 500 free requests a day |
| 2 | `gemini-3.1-flash-lite` | Shuts down 2027-05-07 |
| 3 | `gemini-3.8-flash` | Third-party sources report about 20 free requests a day |
| 4 | `gemini-3.6-flash` | Limit not confirmed |
| 5 | `gemini-4-hydrogen` | Limit not confirmed; test before relying on it |
| 6 | `gemini-3-flash-preview` | Preview; limit not confirmed |

- Limits are per Google project. Check the real ones on the AI Studio rate-limit page.
- Google's pricing page indicates free-tier content is used to improve its products.
- Another provider (such as Groq) may be added later, so keep reply generation in its own module.

## Database tables

| Table | Columns | Purpose |
|---|---|---|
| `history` | id, chat_id, role, content, created_at | All messages, kept until `/clear` |
| `summaries` | chat_id, summary, last_message_id, updated_at | Running summary |
| `settings` | chat_id, model | Chosen model |
| `spent_models` | model, pacific_date | Daily quota used up |
| `updates` | update_id, created_at | Skip repeat deliveries |

Storage is the built-in SQLite. Index `history (chat_id, id)`. Delete old `spent_models`
and `updates` rows. Conversations are stored on Telegram's platform and are not shared
with the CLI's `checkpoints.db`.

## Memory

- Each turn sends the summary plus every message newer than `last_message_id`.
- At 20 unsummarised messages (either side counts), merge the oldest 10 into the summary.
  After the first run this happens every 5 exchanges, about 1.2 Gemini calls per turn.
- Summarise after the reply is sent. If it fails, keep the messages and retry next turn.
- The summary holds current concerns, advice given and anything the user asked to be remembered.
- Save the user message and reply together, only after Gemini answers. Order by `id`.
- Roles are `user` and `model`. Passages, commands and errors are not saved.

## Commands

| Command | Effect |
|---|---|
| `/start`, `/help` | Intro and command list |
| `/clear` | Delete this chat's history and summary |
| `/models` | List models, mark current and spent |
| `/model 2` | Switch model by number or name |

## Behaviour changes

- **One Gemini call per turn.** Search always runs, instead of the agent deciding. Saves quota, but greetings get searched too.
- **Running summary plus recent messages.** See Memory.
- **Short follow-ups** are searched together with the previous message. Test that this does not drag in the old topic. The length that counts as short is still to be chosen.
- **Prompt additions:** `prompts.py` has no explicit rule for these, so `prompt.js` adds two: gently decline unrelated requests, and answer greetings without forcing in a passage.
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
| 0. Test | Scaffold, add keys, call all three APIs and time them, check each model and its settings, check there is time for a summary call after replying | All respond through `npx tgcloud run` |
| 1. Core | Owner check, retrieval, MMR, Gemini reply | A question gets a grounded answer |
| 2. Memory | Tables, history, summary, `/clear` | Follow-up questions work |
| 3. Robustness | Rotation, commands, duplicate guard, error replies, local tests for `mmr.js` and `text.js` | Failures give a readable message |
| 4. Deploy | `push`, `migrate`, try on a phone | The bot answers in Telegram |

**Fallback:** if phase 0 hits time limits or blocked hosts, host the Python app elsewhere and add a Telegram front end that calls `ChatSession.ask()`.

## Owner's setup steps

1. Create the bot in @BotFather and turn on **Serverless**.
2. Scaffold: `npm create @tgcloud/bot telegram`
3. In `telegram/`, run `npx tgcloud login` with the CLI access token.
4. Put the API keys in `tgcloud/lib/secrets.js` and add that file to `.gitignore` before the first commit.
5. Provide the numeric Telegram user ID (or log it during testing).

## Open questions

- What message length counts as a short follow-up?
- What does the platform cost, and what are its limits?
