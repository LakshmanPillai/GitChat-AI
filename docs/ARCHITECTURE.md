# System architecture

GitChat is a single-user application with a same-origin web client and one Python service. The browser has no provider credentials. The API has sole responsibility for outbound GitHub and Gemini calls, CPU inference, snapshots and history.

## Code map

| Module | Responsibility |
| --- | --- |
| `frontend/src/main.tsx` | Health and repository lists, job polling, active repository, lazy workspace loading |
| `Home.tsx`, `ui.tsx` | URL form, examples, progress, recent repositories, theme and native dialogs |
| `Workspace.tsx`, `Panels.tsx` | Selected conversation and answer, drawers, explorer, composer and destructive-action confirmations |
| `Content.tsx`, `api.ts` | Safe Markdown rendering, code presentation, typed requests and Markdown downloads |
| `backend/app/main.py` | FastAPI application factory, validation errors, middleware, routes, concurrency limits |
| `config.py`, `models.py` | Pydantic settings, API payloads and internal snapshot models |
| `github.py` | URL parsing, GitHub REST access, path, mode, size and text filtering |
| `indexing.py` | In-memory job state, concurrent downloads, chunk and embedding batches, snapshot publication |
| `storage.py` | SQLite transactions, snapshot and history queries, optimistic conversation updates |
| `rag.py` | LangChain splitting, lazy encoder, in-memory FAISS cache and query ranking |
| `generation.py` | System instruction, JSON context, Gemini adapter, citation validation and no-key mode |

## Lifecycle

```mermaid
sequenceDiagram
    participant UI as Browser
    participant API as FastAPI
    participant Worker as Indexer
    participant GH as GitHub
    participant DB as SQLite
    participant LLM as Gemini
    UI->>API: POST /api/repos
    API-->>UI: 202 with job ID and repository ID
    API->>Worker: Run background task on cache miss
    Worker->>GH: Metadata, branch commit, recursive tree, allowed blobs
    loop Until ready or failed
      UI->>API: GET /api/jobs/{id}
      API-->>UI: Stage and actual completed count
    end
    Worker->>Worker: Split source and embed on CPU
    Worker->>DB: Save complete snapshot in one transaction
    UI->>API: POST /api/repos/{id}/chat
    API->>DB: Load snapshot and matching conversation
    API->>API: Embed question and search FAISS
    opt Gemini configured
      API->>LLM: System instruction and bounded evidence
      LLM-->>API: Answer and source IDs
    end
    API->>DB: Recheck revision and save turn
    API-->>UI: Conversation including resolved references
```

### Repository identity and snapshots

A repository ID is the first 32 hexadecimal characters of a SHA-256 digest of its lowercased canonical owner and name. This is a stable lookup key. It grants no authorization. The default branch is resolved to a commit before any file reads. GitHub links include that same commit. Refresh downloads a new snapshot even when the last commit is unchanged, so changed settings can be applied.

The indexer admits two concurrent jobs and coalesces duplicate work for a repository. Each job uses at most six download threads. Cancellation is cooperative, checked between work units. The API retains up to 100 job records in memory. A restart loses unfinished work. A previously saved index remains available until a replacement is committed.

### Persistence and consistency

`backend/data/gitchat.sqlite3` uses write-ahead logging, foreign keys and parameterized queries. Each operation opens and closes its connection. The data model is small enough to avoid a dedicated database server.

| Table | Key | Stored data |
| --- | --- | --- |
| `repositories` | repository ID | Metadata including commit, embedding model and timestamp, JSON chunks, little-endian float32 vectors |
| `files` | repository ID and path | Language, normalized text and commit URL |
| `chats` | conversation ID, indexed by repository | Title, update time and a JSON array of turns including evidence |

Replacing an index updates its metadata and replaces file rows in a transaction. Old chats retain evidence and original links. On a new commit the UI avoids opening current files as if they were the old revision. Deleting the repository cascades to its files and chats. Deleting a conversation leaves all indexes intact.

A chat append starts a short write transaction after inference. It checks that the repository's indexing timestamp still matches and that the conversation's update timestamp has not changed. A concurrent refresh, delete or competing answer can produce HTTP 409. This keeps a delayed answer from silently overwriting newer context. The whole conversation travels in the response, which is convenient for this scale. Threads are capped at 100 turns.

### API and browser behavior

Vite forwards API and documentation paths to FastAPI. Nginx does the same in Compose. The application uses HTTP polling during indexing, avoiding a permanent socket. Synchronous model operations and retrieval run in a worker thread. Three chat requests may be in progress. Encoding is serialized to bound CPU and memory pressure. The client cancels fetch requests with AbortController, and the server checks for disconnection before generation and before saving.

The browser maintains the current repository and selection in React state. Switching repositories remounts the workspace, discarding transient state. Reopening the page shows the entry form, and the recent repositories dialog restores local data. Only the theme is stored in browser local storage. The local server owns conversations. Native dialogs provide focus containment and Escape behavior for mobile drawers.

### Trust boundaries

- Only a strict HTTPS GitHub repository root enters the importer. Metadata must describe the same public repository. The backend constructs requests for two fixed GitHub hosts, refuses redirects and keeps any token off the raw host.
- Paths stay database keys. The importer ignores symlinks, unsupported file types, common credential names, generated content, binary payloads and oversized files. No checkout, shell, repository dependency installation or code execution occurs.
- Plain text, JSON and validated numeric arrays are used for persistence. GitChat never loads repository-provided model weights, pickle data or native index files. The embedding model is operator configuration.
- The repository and model answer are both untrusted. The UI suppresses raw HTML, remote Markdown images and arbitrary Markdown hyperlinks. GitChat generates its own source URLs. No agent tools are available to the model.
- The server binds to loopback in development, checks hosts and origins, and limits writes to 45 per minute globally with a 24,000-byte body limit. Limits protect this local instance. They cannot provide tenant isolation.
- A private deployment should restrict machine access and protect the disk, environment file and backups. A public service requires real identities, access control, independent per-user storage boundaries, shared limits and protected provider credentials.

### Growth path

A second API process would require shared job and admission state. For larger repositories consider incremental processing by blob ID, measured retrieval benchmarks, an external worker and a different search index. For longer conversations, separate turn rows would reduce full-thread rewrites. Those changes carry complexity that the current repository limits avoid.

