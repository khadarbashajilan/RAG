# Marcus Aurelius Meditations RAG

A side project: chat with a Stoic mentor grounded in *Meditations*.

```bash
uv sync
cp .env.example .env     # add your keys
uv run stoic-rag-ingest  # once, with the PDF in data/
uv run stoic-rag
```

MIT License
