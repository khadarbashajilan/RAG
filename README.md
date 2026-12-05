# Marcus Aurelius Meditations RAG

A Retrieval-Augmented Generation (RAG) application that delivers context-aware Stoic guidance grounded in the teachings of Marcus Aurelius' *Meditations*. The system combines semantic search, conversation memory, and large language models to generate responses based on relevant source passages rather than relying solely on model knowledge.

---

## Overview

Large language models are powerful conversational tools, but they often lack grounding in specific source material. This project addresses that limitation by implementing a RAG pipeline that retrieves relevant passages from *Meditations* and uses them as context for response generation.

The result is an AI assistant capable of providing practical Stoic insights while remaining anchored to the philosophical principles found in the original text.

---

## Branches

| Branch | Contents |
|---|---|
| `main` | CLI app |
| `telegram-bot` | CLI app and the Telegram bot |

---

## Two Apps in One Repo

| | CLI app | Telegram bot |
|---|---|---|
| Code | `stoic_rag/` (Python) | `telegram/` (JavaScript) |
| Status | Usable | Tested locally only; waiting for Telegram Serverless beta access |
| Run | `./run.sh` or `uv run stoic-rag` | See [Telegram Bot](#telegram-bot-serverless) |
| Search | `gemini-embedding-2`, index `meditations-gemini` | Same model and index |
| Chat models | `FREE_MODELS` in `stoic_rag/config.py` | `MODELS` in `telegram/tgcloud/lib/config.js` (`gemini-3.5-flash-lite` first) |
| When it searches | The agent decides | On every message |
| Memory | Local SQLite with summarisation | Telegram's database with its own running summary |
| Users | Whoever runs it | The owner only |

The two do not share conversation history or code. A change to the prompt or a setting in one
must be repeated in the other. Both need the book ingested once with `uv run stoic-rag-ingest`.

The rest of this README describes the CLI app unless it says otherwise.

---

## Key Features

* Retrieval-Augmented Generation (RAG) architecture
* Semantic search over *Meditations*
* Context-aware conversational responses
* Conversation memory via SQLite (wiped on each `./run.sh` launch)
* Automatic conversation summarization to manage context length
* Vector similarity search using Pinecone
* Grounded responses based on retrieved passages
* CLI-based chat interface with live spinner and Markdown-rendered panels
* Automatic fallback across 11 free Gemini models on daily-quota exhaustion
* Manual model switching and mid-session memory reset via slash commands
* One `stoic_rag` package with a single config module — no import-time network calls, no duplicated tunables
* 50 unit tests covering query cleanup, model routing, config defaults, and quota handling — no API keys needed to run them

---

## Example Interaction

### User

> I'm feeling anxious about a presentation tomorrow.

### Assistant

> Marcus Aurelius frequently reminded himself that external events are not fully within our control, but our judgments about them are. Focus your energy on preparation, clarity, and effort rather than the outcome. The presentation itself is temporary; your character and response to it are what truly matter.

---

## System Architecture

```text
User Query
     │
     ▼
CLI Interface (Rich)
     │
     ▼
LangGraph Agent  ──  Summarization Middleware (over 2000 tokens, keep last 10)
     │
     ├─► SQLite Checkpointer (wiped on ./run.sh launch)
     └─► Search Tool
            │
            ▼
      Heuristic Query Cleanup (local, no API call)
            │  "how do i dweal w fwar?" → "how do i deal w fear?"
            ▼
      Gemini Embeddings (gemini-embedding-2, 1024-dim)
            │
            ▼
      Pinecone MMR (meditations-gemini, k=3)
            │
            ▼
      Relevant Passages
            │
            ▼
       Gemini (active model in the free rotation, 4096 tokens)
            │
            ▼
      Grounded Response
            │
            ▼
      Daily quota hit?  →  rotate to next free model, rebuild agent
```


---

## Technical Stack

### Backend

* Python 3.12+
* LangChain + LangGraph (agent framework)
* Google Gemini free-tier rotation (default `gemini-3.5-flash` plus 10 fallback flash models, `max_output_tokens=4096`, `thinking_level=low` on Gemini 3+ models only)
* Gemini Embedding 2 (embeddings, 1024 dims)
* Query preprocessing via heuristic cleanup (typo/filler stripping, out-of-scope detection) — no API call
* Automatic model rotation when one model's free-tier daily quota runs out, with backoff retry for per-minute throttling
* `/model`, `/models`, `/clear`, `/help` commands to inspect and switch the rotation and reset memory

### Vector Database

* Pinecone (serverless)

### Persistence

* SQLite (conversation checkpoints via langgraph-checkpoint-sqlite)

### Interface

* Rich (CLI)

### AI Concepts Implemented

* Retrieval-Augmented Generation (RAG)
* Semantic Search with MMR (Maximal Marginal Relevance)
* Text Chunking
* Embeddings
* Vector Similarity Retrieval
* Conversational Memory (SQLite, wiped on each `./run.sh` launch)
* Conversation Summarization (automatic context management)
* Prompt Engineering
* Tool-use Agents

---

## How It Works

### 0. Query Preprocessing

User queries are messy — typos, all-caps rants, conversational rambling. When the agent calls the `search_meditations` tool, a local heuristic pass (no API call, no tokens spent) normalizes the query to lowercase, fixes known typos, strips filler words, and detects out-of-scope queries (e.g. "best pizza in town"). An out-of-scope query short-circuits with a canned "outside the scope of Stoic philosophy" reply and never touches Pinecone.

### 1. Document Processing

The PDF version of *Meditations* is loaded and divided into manageable text chunks suitable for embedding and retrieval.

### 2. Embedding Generation

Each chunk is converted into 1024-dimensional vector embeddings using Google's gemini-embedding-2 model.

### 3. Vector Storage

Generated embeddings are stored in a Pinecone serverless index (`meditations-gemini`) for efficient similarity search.

### 4. Retrieval

When a user submits a query, the system retrieves the 3 most relevant passages using Maximal Marginal Relevance (MMR) to balance relevance and diversity.

### 5. Agent Processing

A LangGraph agent receives the query, searches the vector store via a tool, and generates a response grounded in the retrieved passages. The agent maintains conversation history in a SQLite database and automatically summarizes older messages to manage context length.

### 6. Response Generation

The language model generates a response grounded in both the retrieved content and ongoing conversation context, delivered via a Rich CLI interface. If the response is truncated due to the token limit, a visible warning is shown below the panel.

### 7. Quota Management

Google enforces free-tier daily quotas per model, so exhausting one model does not have to end the session. A per-minute `429` triggers exponential backoff (using the `retryDelay` the API returns, capped at 60s, up to 4 attempts). A *daily* quota error marks that model as spent, moves to the next model in the rotation, and rebuilds the agent around it. When every model is spent, the CLI prints the Pacific-time reset.

---

## CLI Commands

| Command | Effect |
|---|---|
| `/exit` (or `exit`, `0`) | Quit |
| `/clear` | Delete the conversation checkpoint for the current thread — clean slate without restarting |
| `/model` | Switch to another Gemini model by number or name; the agent is rebuilt |
| `/models` | List the rotation, marking models whose daily quota is spent |
| `/help` | Show the command list |

---

## Project Structure

```text
.
├── data/                            # Source PDF + SQLite memory (both gitignored)
│   ├── Marcus-Aurelius-Meditations.pdf
│   └── checkpoints.db               # conversation memory (deleted by run.sh)
├── stoic_rag/                       # the package — 2 levels, no nesting
│   ├── config.py                    # every tunable + env validation. Nothing else reads os.environ
│   ├── query.py                     # typo/filler/out-of-scope cleanup (no API call)
│   ├── prompts.py                   # the system prompt, as prose
│   ├── models.py                    # ModelRouter + build_llm
│   ├── retrieval.py                 # embeddings, vector store, retriever, search tool
│   ├── memory.py                    # SqliteSaver + thread config
│   ├── agent.py                     # build_agent() factory
│   ├── session.py                   # retry loop + daily-quota rotation
│   ├── cli.py                       # Rich rendering + slash commands
│   └── ingest.py                    # PDF → chunks → Pinecone
├── tests/                           # pytest, no network needed
├── pyproject.toml
├── .env.example
├── .gitignore
└── run.sh                           # venv setup + memory wipe, then launch
```

---

## Engineering Challenges

### Maintaining Philosophical Consistency

Ensuring responses remain aligned with Stoic principles while still addressing modern-day questions.

### Retrieval Quality

Selecting chunk sizes and retrieval strategies that maximize relevance without losing context.

### Context Management

Balancing retrieved passages and conversation memory within model context limits.

### Hallucination Reduction

Grounding responses in retrieved source material to improve factual and thematic consistency.

---

## Getting Started

### Prerequisites

* Python 3.12+
* Pinecone Account
* Google AI Studio API Key (free tier available)

### Installation

Clone the repository:

```bash
git clone https://github.com/khadarbashajilan/RAG.git
cd RAG
```

Install dependencies using uv:

```bash
uv sync
```

### Environment Configuration

Create a `.env` file from the provided example:

```bash
cp .env.example .env
```

Update the values inside `.env` with your credentials:

```env
GEMINI_API_KEY=your_gemini_api_key
PINECONE_API_KEY=your_pinecone_api_key
```

Optional — override the model rotation and LLM tuning (comma-separated rotation, tried in order):

```env
GEMINI_MODELS=gemini-3.5-flash,gemini-3.5-flash-lite,gemini-3.8-flash
THINKING_LEVEL=low
MAX_OUTPUT_TOKENS=4096
TEMPERATURE=0.7
```

`THINKING_LEVEL` is only sent to Gemini 3+ models (2.5 rejects it) and `TEMPERATURE` is only sent to non-`lite` models.

Get your free Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey).
The same Gemini key is used for replies and embeddings.

> **Do not also export `GOOGLE_API_KEY`.** The `google-genai` SDK prefers `GOOGLE_API_KEY` over `GEMINI_API_KEY` and warns when both are set. `load_dotenv()` does not override variables that already exist in the environment, so a shell export silently overrides your `.env` value and the app runs on a different key than you think. If you see `Both GOOGLE_API_KEY and GEMINI_API_KEY are set`, remove the shell export.

### Build the Vector Database

The source PDF is **not** committed (it is gitignored). Fetch a public-domain copy of *Meditations* and drop it in place:

```bash
mkdir -p data
# then save your copy as data/Marcus-Aurelius-Meditations.pdf
```

Process *Meditations*, generate embeddings, and populate the Pinecone vector index:

```bash
uv run stoic-rag-ingest
```

Chunk IDs are derived from a SHA1 of the page content, so re-running is safe — already-stored chunks are skipped.

### Run the Application

```bash
./run.sh
```

`run.sh` clears `data/checkpoints.db` for a clean slate, then launches `uv run stoic-rag`. Missing API keys are reported by name, with a link to each provider's console, and the app exits rather than failing later mid-conversation.

Running `uv run stoic-rag` directly also works, but keeps any existing conversation history.

### Run the Tests

```bash
uv run pytest
```

The suite covers query cleanup, the model router, LLM parameter gating, config defaults, chunk-ID stability, and the retry/quota helpers. It needs no API keys and makes no network calls.

## Telegram Bot (Serverless)

A private Telegram version lives in `telegram/`. It is tested locally only; running it needs
access to Telegram's Serverless beta. Design: [docs/telegram-technical-design.md](docs/telegram-technical-design.md).

```bash
cd telegram
npm install
npm test                                      # local tests, no keys needed
cp secrets.example.js tgcloud/lib/secrets.js  # then fill in your keys (git-ignored)
```

Set `PINECONE_HOST` in `tgcloud/lib/config.js`, then, once Serverless is enabled for your bot:

```bash
npx tgcloud login      # CLI access token from BotFather -> your bot -> Serverless -> CLI Access
npx tgcloud push       # deploy; the keys in secrets.js are uploaded to Telegram
npx tgcloud migrate    # create the database tables
```

Message the bot: it replies with your Telegram ID. Put it in `OWNER_ID` in `config.js` and
run `npx tgcloud push` again.

---

## Future Improvements

* Web interface using Streamlit or React
* Source citations for retrieved passages
* Hybrid search (keyword + vector retrieval)
* Evaluation metrics for retrieval accuracy
* Support for additional Stoic philosophers
* Docker deployment
* API endpoint for external integrations

---

## Why I Built This

I've always been fascinated by how timeless philosophical ideas can remain relevant in modern life. While studying Stoicism, I realized that many people struggle to apply philosophical concepts to real-world situations despite their practical value.

This project allowed me to explore Retrieval-Augmented Generation while building something personally meaningful: an AI system that transforms a classic philosophical text into an interactive, conversational experience.

Beyond the technical implementation, the project reflects my interest in creating AI systems that are grounded, useful, and capable of making complex knowledge more accessible.

---

## Skills Demonstrated

* Python Development
* Large Language Model Integration (Google Gemini)
* Retrieval-Augmented Generation (RAG)
* LangChain + LangGraph Agent Framework
* Vector Databases (Pinecone)
* Persistent Conversation Memory (SQLite)
* Prompt Engineering
* Semantic Search with MMR
* AI Application Development
* System Design
* Conversational AI
* Error Handling & Rate Limit Management
* Free-Tier Quota Management with Multi-Model Fallback

---

## License

MIT License

---

*"You have power over your mind — not outside events. Realize this, and you will find strength."*
— Marcus Aurelius
