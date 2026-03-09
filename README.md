# AIOps Control Room

An MVP AIOps product scaffold with four core capabilities:

1. Log observability
2. Error signature extraction
3. Knowledge retrieval via lightweight RAG
4. Agentic chatbot reasoning over logs and runbooks

## Stack

- Runtime: Node.js 24+
- Backend: native `http` server, JSON APIs, filesystem-backed persistence
- Frontend: static HTML/CSS/JS dashboard
- Storage: JSON files in `./data`
- LLM: optional OpenAI-compatible `/chat/completions` endpoint through environment variables

## Run

```bash
npm start
```

Open `http://localhost:3000`.

## Smoke Test

```bash
npm run smoke
```

## Environment Variables

- `PORT`: server port, defaults to `3000`
- `DATA_DIR`: storage path, defaults to `./data`
- `MODEL_BASE_URL`: optional model endpoint base URL
- `MODEL_API_KEY`: optional API key
- `MODEL_NAME`: optional model name

If the model variables are not set, the chatbot still works with deterministic tool orchestration and evidence summarization.

## API Surface

- `POST /api/demo/seed`: load demo logs and runbooks
- `POST /api/logs/ingest`: ingest one log or a log array
- `GET /api/logs`: search/filter logs
- `GET /api/logs/summary`: aggregate observability summary
- `POST /api/signatures/extract`: cluster recurring failures into signatures
- `POST /api/knowledge/documents`: ingest a runbook or SOP
- `GET /api/knowledge/documents`: list knowledge documents
- `GET /api/knowledge/search?q=...`: retrieve top-matching chunks
- `POST /api/chat`: run the incident copilot

## Product Flow

- Logs are normalized and persisted on ingest.
- Signature extraction clusters similar failures by normalized message and stack lead.
- Knowledge documents are chunked and scored with token-overlap retrieval.
- The chatbot chooses an intent, gathers logs/signatures/knowledge, and returns an operator-facing answer.
- When an external model is configured, the same evidence bundle is handed to the model for a richer final response.

## Next Up

- Replace JSON storage with a durable database and object store.
- Swap lightweight retrieval for embeddings and vector search.
- Add streaming ingestion, auth, multi-tenant separation, and alert integrations.
- Introduce traces, metrics, and action execution for deeper agent autonomy.
