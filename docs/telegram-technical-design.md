# Technical design: Stoic bot on Telegram Serverless

Status: **built and tested locally; not yet run on Telegram** (2026-12-05).
Serverless beta access is pending.
Background and decisions: [telegram-serverless-plan.md](telegram-serverless-plan.md).

## 1. Scope

A private Telegram bot, for its owner only, that answers as the Stoic mentor using passages
from *Meditations*. It is written in JavaScript and runs on Telegram Serverless. The Python
CLI is unchanged and ingest stays in Python.

Out of scope: ingest, other users, shared history with the CLI, non-text messages.

## 2. Architecture

```text
Telegram ──update──> handlers/message.js (Telegram Serverless)
                        ├─> built-in SQLite   history, summary, settings
                        ├─> Gemini            embedding
                        ├─> Pinecone          passages
                        ├─> Gemini            reply and summary
                        └─> Bot API           send reply
```

## 3. Platform constraints

From the [Serverless docs](https://core.telegram.org/bots/serverless):

- ES modules only. Imports are limited to `sdk` and project modules. No npm packages.
- A handler is `export default async function (message, ctx)`. The raw update is `ctx.update`.
- `sdk` provides `db`, `api`, `fetch` and `BotApiError`. All database calls are async.
- No foreign keys. Transactions are not documented.
- `fetch` responses are capped at 30 MB.
- `push` deploys code only. `migrate` applies schema changes.

**Not documented**, so not assumed: execution time and memory limits, `fetch` timeout, what
happens when a handler throws, update redelivery, concurrency, work after replying, and a
runtime secrets store.

## 4. Layout

```text
telegram/
├─ test/                  # local tests, outside tgcloud/ so not deployed
└─ tgcloud/
   ├─ handlers/message.js
   ├─ schema.js
   └─ lib/
      ├─ config.js        # settings, model list, owner ID, Pinecone host
      ├─ secrets.js       # API keys, git-ignored
      ├─ prompt.js        # system and summary prompts
      ├─ retrieval.js     # embedding and Pinecone
      ├─ mmr.js           # pure function
      ├─ gemini.js        # generation and model rotation
      ├─ chat.js          # one turn: search, prompt, generate
      ├─ summary.js       # folds old messages into the summary
      ├─ commands.js      # slash commands
      ├─ http.js          # JSON POST and ApiError
      ├─ errors.js        # UserError
      ├─ history.js       # all database access
      └─ text.js          # pure helpers
```

## 5. Module interfaces

| Module | Function | Returns |
|---|---|---|
| `retrieval.js` | `searchPassages(query)` | Up to 3 passage strings |
| `mmr.js` | `mmr(queryVector, candidates, k, lambda)` | Selected candidates |
| `gemini.js` | `generate({ system, contents, preferred })` | `{ text, model, finishReason }` |
| `chat.js` | `answer(chatId, text)` | Reply text |
| `summary.js` | `summariseIfDue(chatId)` | |
| `commands.js` | `runCommand(chatId, text)` | Reply text |
| `history.js` | `claimUpdate(updateId)` | `false` if already seen |
| | `loadContext(chatId)` | `{ summary, messages }` |
| | `saveExchange(chatId, userText, replyText)` | |
| | `saveSummary(chatId, summary, lastId, previousLastId)` | |
| | `clearChat(chatId)` | |
| | `getModel(chatId)`, `setModel(chatId, name)` | |
| | `markSpent(model)`, `spentToday()` | |
| `text.js` | `splitMessage(text, limit)` | Array of parts |
| | `searchText(current, previous)` | Text to embed |

## 6. Request flow

1. Ignore the message unless `message.from.id` is the owner and the chat is private.
2. `claimUpdate(ctx.update.update_id)`; stop if already seen.
3. No `text`: reply that only text is supported.
4. Starts with `/`: run the command and stop.
5. `api.sendChatAction({ chat_id, action: 'typing' })`.
6. `loadContext`, then `searchText` and `searchPassages`.
7. `generate` the reply.
8. `splitMessage` and `api.sendMessage` each part, with no `parse_mode`.
9. `saveExchange`.
10. `summariseIfDue`.

The whole flow is wrapped in `try/catch`. On failure the user gets a short error message and
nothing is saved to history.

An update is claimed before processing, so a crash midway drops that message instead of
answering it twice.

## 7. Database

```js
import { table, integer, text, index } from 'sdk/db';

export const history = table('history', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  chatId:    integer('chat_id').notNull(),
  role:      text('role').notNull(),              // 'user' | 'model'
  content:   text('content').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({ byChat: index('history_chat_id').on(t.chatId, t.id) }));

export const summaries = table('summaries', {
  chatId:        integer('chat_id').primaryKey(),
  summary:       text('summary').notNull(),
  lastMessageId: integer('last_message_id').notNull(),
  updatedAt:     integer('updated_at').notNull(),
});

export const settings = table('settings', {
  chatId: integer('chat_id').primaryKey(),
  model:  text('model').notNull(),
});

export const spentModels = table('spent_models', {
  model:       text('model').primaryKey(),
  pacificDate: text('pacific_date').notNull(),
});

export const updates = table('updates', {
  updateId:  integer('update_id').primaryKey(),
  createdAt: integer('created_at').notNull(),
});
```

- `claimUpdate` runs `INSERT OR IGNORE` through `db.run` and checks `rowsAffected`.
- A `spent_models` row counts only while `pacific_date` is today.
- Rows in `updates` older than 3 days are deleted.

## 8. Retrieval

**Search text.** If the new message is short (proposed: under 8 words) and there is a previous
user message, embed both joined by a newline. Otherwise embed the new message alone.

The request shapes below are to be confirmed in phase 0.

| Call | Request | Response used |
|---|---|---|
| `POST .../v1beta/models/gemini-embedding-2:embedContent`, `x-goog-api-key` | `{ content: { parts: [{ text }] }, taskType: 'RETRIEVAL_QUERY', outputDimensionality: 1024 }` | `embedding.values` |
| `POST https://<index-host>/query`, `Api-Key` | `{ vector, topK: 6, includeValues: true, includeMetadata: true }` | `matches[].values`, `matches[].metadata.text` |

**MMR.** Pick 3 of the 6, with lambda 0.5 and cosine similarity. The first pick is the closest
to the query. Each later pick maximises
`lambda * sim(query, d) - (1 - lambda) * max sim(d, selected)`.

No matches: Gemini is told no passage was found.

## 9. Generation

`POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`,
key in the `x-goog-api-key` header.

```js
{
  systemInstruction: { parts: [{ text: SYSTEM_PROMPT + summaryBlock }] },
  contents: [
    ...history,   // { role: 'user' | 'model', parts: [{ text }] }
    { role: 'user', parts: [{ text: passagesBlock + userText }] },
  ],
  generationConfig: {
    maxOutputTokens: 4096,
    temperature: 0.7,                          // omit for 'lite' models
    thinkingConfig: { thinkingLevel: 'low' },  // only for version 3 and later
  },
}
```

The reply is the joined text parts of `candidates[0].content.parts`, excluding thought parts.
An empty reply is an error. If `finishReason` is `MAX_TOKENS`, add a note that it was cut off.

**Prompt.** `prompt.js` ports `prompts.py` and adds: gently decline unrelated requests; answer
greetings without forcing in a passage; treat the summary as background about the user.

### Model rotation

Order: `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.8-flash`,
`gemini-3.6-flash`, `gemini-4-hydrogen`, `gemini-3-flash-preview`.

Start with the chosen model (or the first), skipping any spent today.

| Result | Action |
|---|---|
| 429, daily quota | Mark spent, try the next model |
| 429, short limit | Ask the user to retry shortly; no waiting |
| 404 | Try the next model and log the name |
| 5xx | Try the next model once |
| 400, 401, 403 | Stop with an error; log status and message |
| All spent | Say so, with the reset time (midnight Pacific) |

Daily and short limits are told apart by the quota ID in a real error body. Match on a
per-day marker only, not `FreeTier`.

## 10. Memory

- Context is the summary plus all messages with `id > last_message_id`.
- When 20 or more are unsummarised, the oldest 10 are merged with the old summary by one
  Gemini call, using the same rotation.
- The summary prompt keeps current concerns, advice given and things the user asked to be
  remembered, in under 200 words (proposed).
- The summary and `last_message_id` are written in one upsert, only on success.
- Messages are never deleted except by `/clear`, which empties `history` and `summaries`.

## 11. Commands

| Command | Effect |
|---|---|
| `/start`, `/help` | Intro and command list |
| `/clear` | Delete history and summary |
| `/models` | List models, mark current and spent |
| `/model <number or name>` | Switch model |

Unknown commands get the help text.

## 12. Security

- Everyone but the owner is ignored.
- `secrets.js` is git-ignored but **is uploaded to Telegram** on deploy. Use keys made only
  for this bot.
- Never log keys, request headers or whole error objects from API calls.
- Conversations are stored on Telegram's platform. Google's pricing page indicates free-tier
  content is used to improve its products.

## 13. Testing

| Level | What | How |
|---|---|---|
| Local | `mmr.js`, `text.js` | `node --test` |
| Platform | Handler with a sample message and `ctx` | `npx tgcloud run` |
| End to end | Chat, follow-up, 20+ messages, every command | On a phone |

`run` executes on the platform, so check whether it writes to the real database before using
it with real history.

## 14. Phases

### Phase 0: feasibility

| Task | Who |
|---|---|
| Create the bot, enable Serverless, scaffold, `npx tgcloud login` | Owner |
| Add `secrets.js` to `.gitignore`, then add keys | Developer, then owner |
| Call Pinecone and Gemini (embedding and replies); time each; confirm request shapes and the `text` field | Developer |
| Try each model with its settings; capture a real 429 body if one occurs | Developer |
| Check that Pacific dates can be computed with `Intl` | Developer |
| Check that code still runs after `sendMessage`, long enough for a summary call | Developer |

**Done when:** all three services respond and a full turn plus summary completes.
**If it fails:** switch to [the hosted Python plan](telegram-python-hosted-plan.md). If only
the work after replying fails, summarise before replying on the turns that need it.

### Phase 0 results (local only)

Run on 2026-12-05 with Node 24, using `telegram/test/sdk.js` in place of the platform `sdk`.
**Nothing has run on Telegram**: the Serverless beta access is still pending.

| Check | Result |
|---|---|
| Gemini embedding | OK, 1024 numbers, 1.1 s |
| Pinecone query | OK, 6 matches with values and `text`, 3.9 s |
| `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | OK, 6.4 s and 4.6 s |
| `gemini-3.6-flash`, `gemini-3-flash-preview` | OK, about 14 s each |
| `gemini-3.8-flash`, `gemini-4-hydrogen` | 503 high demand on this run |

Still to check on the platform: time limits, work after replying, `Intl` time zones,
database behaviour and `run` on a `lib/` module.

### Phase 1: core reply

Build `config.js`, `prompt.js`, `retrieval.js`, `mmr.js`, a single-model `gemini.js`, and the
handler with the owner check.

**Done when:** the owner gets a grounded answer, others get nothing, and MMR tests pass.

### Phase 2: memory

Build `schema.js` and `history.js`, run `migrate`, then add follow-up search, summarising and
`/clear`.

**Done when:** follow-ups work, a summary appears at 20 messages, and `/clear` removes both.

### Phase 3: robustness

Add model rotation, remaining commands, the duplicate guard, error replies, message splitting,
cleanup of old rows and local tests.

**Done when:** a bad model name, a failed call and a long reply are all handled readably.

### Phase 4: deploy

Run `npx tgcloud push` and `npx tgcloud migrate`, test on a phone, and add run steps to the
README.

**Done when:** the bot works in Telegram and the end-to-end checks pass.

Phases 1 to 3 may be pushed to the platform for testing; phase 4 is the final release check.

### Still to do once Serverless access arrives

1. `npx tgcloud login`, then `npx tgcloud run lib/feasibility`.
2. `npx tgcloud push` and `npx tgcloud migrate`; check the schema applies.
3. Set `OWNER_ID` and push again.
4. On a phone: chat, follow-up, 20 messages (summary appears), every command, a long reply.
5. Confirm the summary runs after the reply, and that Pacific dates work.
6. Remove `lib/feasibility.js`.

## 15. Git and code documentation guide

### Rules

- Use a separate branch for each phase: `telegram-bot-phase-<n>`, created from the previous
  phase's branch (or from `main` once that phase is merged).
- Commit and push after **every feature** in the table below, once its check passes.
- One feature per commit. Do not commit broken or untested work.
- Stage files by name. Review `git diff --staged` before committing.
- Commit messages are short and say what changed. No AI attribution lines.
- Open a pull request into `main` when a phase is done. Merge phases in order.
- Never force-push.

```bash
git switch -c telegram-bot-phase-1 telegram-bot-phase-0   # start of a phase
# build one feature, add docstrings, test it
git add <files>
git diff --staged
git commit -m "add MMR selection"
git push -u origin telegram-bot-phase-1   # later pushes: git push
```

`git push` saves code to GitHub. `npx tgcloud push` deploys to Telegram. They are separate.

Before every commit, confirm the secrets stay out:
`git check-ignore telegram/tgcloud/lib/secrets.js` must print the path, and `.tgcloud/` must
not be staged.

### When to commit and push

| Phase | Feature | Commit message | Check first |
|---|---|---|---|
| 0 | Gemini embeddings and new index | `use gemini embeddings` | Tests pass, ingest completes, search returns passages |
| 0 | Scaffold and ignore rules | `scaffold telegram bot` | Secrets file is ignored |
| 0 | Feasibility results written into this document | `record telegram feasibility results` | All services respond |
| 1 | Config and prompt | `add telegram config and prompt` | Module loads with `tgcloud run` |
| 1 | MMR and its tests | `add MMR selection` | `node --test` passes |
| 1 | Retrieval | `add passage retrieval` | Returns 3 passages |
| 1 | Reply and owner check | `answer owner messages` | Owner answered, others ignored |
| 2 | Schema and history | `store chat history` | Follow-up sees earlier messages |
| 2 | Follow-up search | `search short follow-ups with context` | Tests pass |
| 2 | Summary | `summarise older messages` | Summary appears at 20 messages |
| 2 | `/clear` | `add clear command` | History and summary removed |
| 3 | Model rotation | `rotate models on quota errors` | Next model used |
| 3 | `/start`, `/help`, `/models`, `/model` | `add bot commands` | Each command replies |
| 3 | Duplicate guard and cleanup | `skip repeat updates` | Same update handled once |
| 3 | Error replies and splitting | `handle errors and long replies` | Tests pass |
| 4 | README run steps | `document telegram bot setup` | End-to-end checks pass |

### Docstrings

Every module starts with a comment saying what it is for. Every function, exported or not,
has a JSDoc comment with its purpose, parameters, return value and any error it throws.
Update the comment in the same commit as the code.

```js
/**
 * Maximal marginal relevance selection.
 *
 * Pure functions with no `sdk` import, so they can be tested locally.
 * @module mmr
 */

/**
 * Pick passages that are relevant to the query and different from each other.
 *
 * @param {number[]} queryVector - Embedding of the search text.
 * @param {{values: number[]}[]} candidates - Matches returned by Pinecone.
 * @param {number} k - How many to select.
 * @param {number} lambda - 1 favours relevance, 0 favours variety.
 * @returns {{values: number[]}[]} Selected candidates, best first.
 */
export function mmr(queryVector, candidates, k, lambda) { /* ... */ }
```

Python changes follow the same rule with module and function docstrings.

## 16. Risks and open items

| Item | Handling |
|---|---|
| Time or memory limits are unknown | Phase 0 |
| Two quick messages may run at once and summarise twice | Update the summary only if `last_message_id` is unchanged |
| Platform cost is unknown | Check before relying on the bot |
| Free model limits and names change | Model list lives in `config.js` |
| No `logs` command is documented | Read logs in the BotFather Serverless console |
| Short-message threshold and summary length | Tune during phase 2 |
