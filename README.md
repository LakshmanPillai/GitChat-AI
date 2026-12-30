# GitChat — AI-Powered Codebase Assistant

Explore a public GitHub repository, ask questions about its implementation, and inspect the code behind each answer. GitChat indexes a snapshot of the default branch on your computer. It uses Gemini for generation and runs retrieval on the CPU.

![GitChat start screen](docs/screenshots/home.png)

## Try it on Windows

Use 64-bit Python 3.11, Node.js 22.12+ with npm, and Git. Python 3.12 is another setup option. Development was verified with Python 3.11 and Node.js 26 on Windows. Allow space for PyTorch, dependencies, the first model download and repository snapshots. Docker is optional.

1. Open a terminal in the project folder. If setup has already completed, skip to step 3.
2. Run `.\setup.bat`. It creates `backend\.venv`, installs Python and frontend packages and creates `backend\.env` only if missing.
3. Set `GEMINI_API_KEY` in `backend\.env` for generated answers. You can also use the local search and file explorer with the key blank.
4. Run `.\start.bat` and keep that window open. Open [GitChat](http://127.0.0.1:5173), [API health](http://127.0.0.1:8000/api/health) or [Swagger](http://127.0.0.1:8000/docs).
5. Stop both processes with Ctrl+C in the launcher or run `.\stop.bat` in a second terminal. The stop command only signals this project's launcher.

```powershell
.\setup.bat
.\start.bat
```

**First question** — Select `vercel/ms` or paste `https://github.com/vercel/ms`. Wait for download, splitting and embedding to complete. Ask “What does this repository do?” and then “How does parse handle invalid input in src/index.ts?” Select the source count below a reply. Open a path for the local file or use the external link to inspect its exact revision on GitHub.

![Live answer and code references](docs/screenshots/chat.png)

[Repository overview](docs/screenshots/overview.png) · [Dark theme](docs/screenshots/dark.png) · [Mobile input](docs/screenshots/mobile.png) · [Mobile references](docs/screenshots/sources-mobile.png)

## Features

- Public repository validation, commit-pinned downloads, file filtering, progress, cancellation, cache reuse and manual refresh.
- Semantic retrieval with local embeddings, file and symbol matching, and structured citations with source text, line ranges and revision links.
- Repository-scoped follow-ups, persistent conversations, regeneration, Markdown export, copy actions and history deletion.
- Expandable explorer, numbered code viewer, README preview, language counts, stars and forks.
- Light and dark themes, keyboard controls, responsive drawers and a collapsible reference panel. Enter sends a question, Shift+Enter adds a line and Escape closes a dialog.

## Architecture

```mermaid
flowchart LR
  U[React workspace] -->|REST and job polling| API[FastAPI]
  API --> I[Background indexer]
  I -->|Metadata, commit, tree, files| GH[GitHub]
  I --> S[LangChain splitting]
  S --> E[MiniLM on CPU]
  E --> DB[(SQLite snapshots and vectors)]
  API --> R[Query encoder and retrieval]
  DB -->|Rebuild flat index| F[FAISS]
  R --> F
  F --> C[Ranked excerpts]
  C --> G[Gemini]
  G -->|Answer and excerpt IDs| API
  API <-->|Conversations| DB
```

**Frontend** uses React, Vite, TypeScript, Tailwind CSS, Lucide, Inter, React Markdown, GFM and React Syntax Highlighter. **Backend** uses FastAPI, Uvicorn, Pydantic, HTTPX, SQLite, LangChain text splitters, Sentence Transformers, NumPy, FAISS CPU and the Google GenAI SDK. Pytest, Ruff, ESLint, Playwright and GitHub Actions cover verification.

The indexer reads supported text without running it. It splits files into overlapping passages and embeds the path and content together. SQLite stores normalized vectors in chunk order. FAISS reconstructs an exact inner-product index for each repository revision. A question uses the same encoder, then a second ranking step considers file names, declarations and question intent. GitChat sends selected passages and bounded same-revision history to Gemini. The server maps returned excerpt IDs to actual files and lines. See [architecture](docs/ARCHITECTURE.md) and [RAG details](docs/RAG_PIPELINE.md).

## Project layout

```text
backend/
  app/               API, configuration, GitHub client, indexing, RAG and storage
  tests/             Unit, HTTP, persistence and optional CPU model checks
  .env.example       Configuration template
  requirements.txt   Tested direct dependencies
frontend/
  src/               React screens, panels, content rendering, API client and styles
  tests/             Playwright browser tests and opt-in live capture
  public/            SVG wordmark symbol
docs/                Design, pipeline, interview preparation, resume and screenshots
scripts/             Windows launcher and live smoke check
.github/workflows/   CI configuration
compose.yaml         Optional private Docker deployment
```

## Configuration

Use the [backend template](backend/.env.example). Real environment variables override this file. Restart after editing. Keep `.env` files, credentials, logs, model caches and database contents out of source control.

| Setting | Default or purpose |
| --- | --- |
| `GEMINI_API_KEY` | Required for generated replies. Obtain a key through [Google AI Studio](https://aistudio.google.com/apikey). Leave blank for explicitly labeled search results. |
| `GITHUB_TOKEN` | Optional GitHub REST token for public data. Sent only to the GitHub API. |
| `GEMINI_MODEL` | `gemini-2.5-flash`. Set a model available to your key with structured JSON support. |
| `EMBEDDING_MODEL` | `sentence-transformers/all-MiniLM-L6-v2`. Use a trusted Sentence Transformers model with safetensors weights. Reindex after changing it. |
| `MAX_FILES` / `MAX_FILE_BYTES` / `MAX_REPO_BYTES` | 500 eligible files, 160,000 bytes each, 4,000,000 eligible bytes total. Oversized individual files are skipped. |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | 850 and 120 characters. Overlap cannot exceed half the target. Refresh after edits. |
| `CONTEXT_CHARS` | 7,000 characters of retrieved text plus metadata and bounded history. |
| `TIMEOUT_SECONDS` | 30 per remote request. Local model loading and whole indexing jobs may take longer. |
| `DATA_DIR` | Defaults to `backend/data`. Use an absolute path for custom storage. |
| `ORIGINS` | Comma-separated browser origins. Default localhost and 127.0.0.1 on ports 5173 and 8080. |
| `VITE_PROJECT_URL` | Optional public project URL for the navigation link, set in `frontend/.env.local` before building. Never put credentials in Vite variables. |

**Privacy** — Questions, excerpts and relevant recent turns go to Google's API when generation is enabled. GitHub receives requests for public metadata and files. The model is first downloaded from Hugging Face. SQLite retains plain source text, vectors and chats on this device. Clear history or remove the complete local repository under **Settings**. Filters reduce exposure of common secret files but cannot identify every hard-coded secret. Use only repositories you are comfortable processing. API use is subject to your own account's quotas and billing.

## Manual development

From the repository root, create the environment and run FastAPI in the first terminal.

```powershell
py -3.11 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
if (!(Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

On Linux or macOS use the equivalent commands.

```sh
python3.11 -m venv backend/.venv
. backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
test -f backend/.env || cp backend/.env.example backend/.env
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In the second terminal, from the project root, run the following. Vite forwards API requests to port 8000. Use `npm.cmd` in PowerShell if execution of npm's PowerShell wrapper is disabled.

```sh
cd frontend
npm ci
npm run dev
```

## API reference

Use [OpenAPI](http://127.0.0.1:8000/openapi.json) or [Swagger UI](http://127.0.0.1:8000/docs) for request and response schemas. The prefix is `/api`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Server status, provider mode and model name |
| POST | `/validate` | Check a public URL against GitHub |
| GET / POST | `/repos` | List snapshots or submit `{"url":"https://github.com/vercel/ms"}` |
| GET / DELETE | `/jobs/{jid}` | Read progress or request cancellation |
| GET / DELETE | `/repos/{rid}` | Read metadata or delete snapshot and conversations |
| POST | `/repos/{rid}/refresh` | Build a replacement snapshot |
| GET | `/repos/{rid}/tree` | List paths and languages |
| GET | `/repos/{rid}/file?path=src%2Findex.ts` | Fetch indexed content |
| POST | `/repos/{rid}/chat` | Send a `question` with optional `conversation_id` and `regenerate` |
| GET / DELETE | `/repos/{rid}/chats` | List or clear conversations for one repository |
| GET / DELETE | `/repos/{rid}/chats/{cid}` | Read or delete a conversation |

Indexing returns HTTP 202 with a job. Poll its ID until `ready`, `error` or `cancelled`. Use `repo_id` from the ready job. An initial chat omits `conversation_id`. Regeneration repeats the latest question with its conversation ID. Request errors carry a `detail` message. Background failures appear in the job's `error` field.

## Tests and checks

Run at the root in PowerShell. The regular backend suite substitutes remote services and an encoder. The optional model check downloads MiniLM if it is missing. The live smoke check requires running servers, indexes a sample repository, creates a local chat and sends a question to Gemini when configured.

```powershell
backend\.venv\Scripts\ruff.exe check backend/app backend/tests scripts
backend\.venv\Scripts\python.exe -m pytest -q
$env:TEST_MODEL='1'
backend\.venv\Scripts\python.exe -m pytest -q backend/tests/test_runtime.py
backend\.venv\Scripts\python.exe scripts/smoke.py
cd frontend
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd test -- app.spec.ts
```

Playwright defaults to installed Chrome on Windows. Set `BROWSER_CHANNEL=msedge` for Edge. On Linux run `npx playwright install --with-deps chromium` before testing. Browser regression tests mock API responses and can launch Vite automatically. To refresh the real screenshots, run the live smoke check with generation enabled, set `$env:LIVE_CAPTURE='1'` and run `npm.cmd test -- live.spec.ts` from `frontend`. See [development log](DEVELOPMENT_LOG.md) for the local results.

## Deployment

The production web build goes to `frontend/dist`. With Docker Engine and recent Docker Compose v2, run `docker compose up --build -d` from the root. Open [the local deployment](http://127.0.0.1:8080). Nginx serves static assets and proxies the API to one internal backend. `docker compose down` stops the stack. The named volume holds the model cache and SQLite data separately from the development directory.

For a private cloud demo, use a Linux VM with Docker and persistent disk. Transfer the tracked source, configure the backend environment on the VM, start Compose, and connect through `ssh -N -L 8080:127.0.0.1:8080 user@host`. Keep the service bound to loopback. Add authentication, per-user authorization, quotas and TLS before exposing it publicly. Run one API process because jobs and request limits are in memory. CI checks backend tests and the frontend build without external API credentials.

## Limits and troubleshooting

- Only public GitHub repositories at their canonical HTTPS URLs are supported. Paste the repository root. A private, renamed, empty, oversized or truncated repository can fail admission.
- The index is a snapshot. Refresh to pick up changes. Large projects and the first model load can be slow on a CPU. Verify connectivity to GitHub, raw.githubusercontent.com and Hugging Face if work stalls.
- For rate limits, wait or configure the appropriate account. A configured but rejected Gemini key produces an error. Removing the key and restarting enables search mode.
- Retrieval can miss relevant passages and generation can misinterpret code. Check the numbered source links. No project code is executed, compiled or tested by the assistant.
- Requests already sent to an external provider can finish after cancellation. Jobs are lost on restart, completed snapshots persist.
- This is a local, single-user tool. Anyone with API access shares its repository data, history and configured API quota. Deleting records does not securely erase the underlying disk.

For placement preparation see [interview questions](docs/INTERVIEW_PREPARATION.md) and [resume material](docs/RESUME.md).


