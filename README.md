# AI Streaming Prompt & Token Playground

![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165%2B-009688?logo=fastapi&logoColor=white)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)

A full-stack LLM streaming playground built with **FastAPI**, the **OpenAI Async SDK**, and **Angular 22 (Signals + Signal Forms)**. Demonstrates non-blocking Server-Sent Events (SSE) over `POST`, resilient client-side `ReadableStream` decoding, request cancellation via `AbortController`, and real-time token/cost accounting.

## Engineering Highlights

- **Non-blocking Async SSE Backend (`POST /api/stream`)**
  - Uses `AsyncOpenAI` with `StreamingResponse(media_type="text/event-stream")` and proxy-safe headers (`Cache-Control: no-cache`, `X-Accel-Buffering: no`).
  - Validates `prompt`, `system_prompt`, `model`, `temperature`, and `max_tokens` with Pydantic v2 bounds (`ge`/`le`, `min_length`/`max_length`).
  - Enforces a 30s upstream timeout, catches provider failures into structured `error` events, and closes the upstream OpenAI stream in `finally` when a client disconnects mid-stream.
- **Custom `POST` SSE Client (`ReadableStream` + `TextDecoder`)**
  - Consumes streamed `POST` responses natively via `fetch()` without `EventSource` limitations.
  - Decodes UTF-8 chunks with `{ stream: true }` and buffers partial `\r?\n\r?\n` frames across TCP boundaries so multi-byte characters and split JSON lines never corrupt output.
- **Reactive UI with Angular 22 Signals & Signal Forms**
  - Manages output text, stream lifecycle (`idle` / `streaming` / `done` / `error`), errors, and token usage with `signal()`, and derives per-run USD cost via `computed()`.
  - Uses `@angular/forms/signals` (`form`, `FormField`, `FormRoot`) for declarative validation matching backend bounds.
  - Wires the **Stop** control to `AbortController`, cleanly aborting the browser HTTP request and triggering FastAPI generator cleanup.

## SSE Event Contract

`POST /api/stream` accepts `{ prompt, system_prompt, model, temperature, max_tokens }` and emits:

| Event | Payload | Purpose |
| --- | --- | --- |
| `delta` | `{"text": "..."}` | Incremental text chunk |
| `usage` | `{"input": int, "output": int, "thinking": int}` | Token usage at end of stream |
| `error` | `{"message": "..."}` | Graceful provider or timeout failure |
| `done` | `{}` | Normal stream completion |

## Tech Stack

- **Backend:** Python 3.14, FastAPI, Pydantic v2, OpenAI Python SDK (`AsyncOpenAI`), `python-dotenv`, `uv`
- **Frontend:** Angular 22, TypeScript, Angular Signals, Angular Signal Forms (`@angular/forms/signals`), Fetch Streams API

## Getting Started

### 1. Backend (FastAPI)

```bash
cd backend
uv sync
```

Create `backend/.env` with your OpenAI key:

```env
OPENAI_API_KEY=your_openai_api_key_here
```

Start the API server (`http://localhost:8000`):

```bash
uv run fastapi dev src/main.py
```

### 2. Frontend (Angular)

```bash
cd frontend
npm install
npm start
```

Open `http://localhost:4200/` in your browser.

## Project Structure

```text
ai-playground/
├── backend/
│   ├── pyproject.toml
│   └── src/
│       └── main.py          # FastAPI app, Pydantic schema, async SSE stream
└── frontend/
    └── src/
        ├── styles.css       # Global base styles
        └── app/
            ├── app.ts       # Signals, Signal Form, ReadableStream SSE client, cost math
            ├── app.html     # Playground UI & form template
            └── app.css      # Minimal UI styles
```
