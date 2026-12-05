# Plan B: Python bot hosted outside Telegram

Status: **plan only, nothing built yet** (written 2026-12-05)

Alternative to [Plan A](telegram-serverless-plan.md). This does **not** use Telegram Serverless:
the existing Python app runs on a machine you control and talks to the Telegram Bot API.

## Goal

Add a Telegram front end beside the CLI, reusing `ChatSession.ask()`.

## Assumptions

- The bot is for the owner only.
- The Pinecone index `meditations-mistral` is already populated.

## Design

```text
Telegram  <--long polling-->  stoic_rag/telegram_bot.py
                                   -> ChatSession.ask()
                                        -> LangGraph agent -> Pinecone, Gemini
                                        -> SQLite checkpoints
```

- **Long polling**, not a webhook: no public URL, domain or TLS certificate needed.
- **No new dependency:** call the Bot API with `requests`, already listed in `pyproject.toml`.
- **One process, one message at a time:** enough for a single user.
- Use a bot without Serverless handlers. `getUpdates` does not work while a webhook is set.

## Changes

| File | Change |
|---|---|
| `stoic_rag/telegram_bot.py` | New: polling loop, owner check, commands, sending replies |
| `stoic_rag/config.py` | Add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_OWNER_ID`, checked only by the bot so the CLI still works without them |
| `pyproject.toml` | Add script `stoic-rag-telegram` |
| `.env.example` | Add the two new variables |
| `.gitignore` | Add `*.db-*` |
| `tests/test_telegram_bot.py` | New: owner check, command routing, message splitting |
| `README.md` | Add run and hosting steps |

`agent.py`, `retrieval.py`, `models.py`, `memory.py` and `ingest.py` stay unchanged.

## Commands

| Command | Effect | Reuses |
|---|---|---|
| `/start`, `/help` | Intro and command list | |
| `/clear` | Delete conversation memory | `session.clear_memory()` |
| `/models` | List models, mark current and spent | `session.router` |
| `/model 2` | Switch model | `session.switch_model()` |

## Behaviour to handle

| Issue | Handling |
|---|---|
| `ask()` raises on non-rate-limit errors | Catch in the loop, reply with a short error, keep running |
| `ask()` sleeps during backoff | Acceptable for one user; later messages wait |
| Telegram's 4096 character limit | Split long replies |
| Slow replies | Send a "typing" action, refreshed while waiting |
| Repeat delivery after a restart | Confirm the update offset before processing; a crash may then drop that one message |
| Network errors while polling | Wait and retry |
| Rich markup and `finish_reason` | Send plain text; mention only truncated replies |

## Fix first

| Where | Problem |
|---|---|
| `query.py` | Substring typo replacement corrupts words |
| `query.py` | Off-topic filter rejects fair questions such as "bad news at work" |
| `query.py` | Filler removal drops meaningful words such as "just" |
| `session.py` | Daily quota markers may also match per-minute limits; check against a real error |

## Security

- Ignore everyone except `TELEGRAM_OWNER_ID`.
- API keys stay in `.env` on the host.
- The bot token is part of every Bot API URL, so never log request URLs or raw `requests` exceptions.
- Run as a normal user, not root.

## Hosting

| Option | Good | Watch out |
|---|---|---|
| Your own computer or a Raspberry Pi | Nothing to rent | Bot is offline when the machine is |
| Small VPS with `systemd` | Always on, disk persists | Monthly cost, you patch it |
| Container platform with an always-on worker | No OS upkeep | Needs a persistent volume for SQLite; check current pricing and sleep rules |
| Request-based serverless (such as Cloud Run or Lambda) | Scales to zero | Needs a webhook instead of polling and an external database; not covered here |

**Recommendation:** a small VPS with `systemd`. Test on your own computer first.

On the host: install `uv`, clone the repo, create `.env`, run `uv sync`, then run
`uv run stoic-rag-telegram` as a service with `Restart=on-failure`.
Do not use `run.sh`: it deletes conversation memory.
The source PDF is not needed on the host.

## Phases

| Phase | Work | Done when |
|---|---|---|
| 0. Fixes | The "Fix first" items, with tests | Tests pass |
| 1. Bot | Polling, owner check, replies | A question gets an answer in Telegram |
| 2. Commands | `/clear`, `/models`, `/model`, splitting, error handling | Failures give a readable message |
| 3. Deploy | Host setup and service | Bot survives a reboot with memory intact |

## A versus B

| | A: Telegram Serverless | B: Hosted Python |
|---|---|---|
| Code | Rewrite in JavaScript | Add one front end |
| Server | None to manage | Yours |
| LangChain and summarisation | Replaced; no summary at first | Kept |
| API keys | Uploaded to Telegram | Stay on your host |
| Unknowns | Platform limits and cost | Hosting choice and cost |

## Open questions

- Which host?
- Owner only, or public? Public needs a thread per chat, per-user limits and concurrency.
