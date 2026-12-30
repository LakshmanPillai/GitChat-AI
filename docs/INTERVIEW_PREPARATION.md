# GitChat interview preparation

Start with a live walkthrough. Open `vercel/ms`, ask what it does, then ask how `parse` handles invalid input. Compare the answer with the cited lines of `src/index.ts`. Show how the file tree, earlier conversation and cached index fit together.

## Product and design

### 1. What problem does GitChat solve?

A developer joining an unfamiliar project often has a question before they know which file to open. GitChat finds likely implementation passages and generates an explanation with links back to those files.

**Follow-up** — How would you demonstrate a wrong answer? Compare a generated claim with the guard conditions in the cited function.

### 2. What are the main components?

React collects a URL and questions. FastAPI imports public files, coordinates CPU retrieval and calls Gemini. SQLite keeps repository snapshots and conversations.

**Follow-up** — Which component owns the API key? Only the backend loads it.

### 3. Why choose a single Python service?

The project runs on a student laptop. One process can host HTTP handlers, a small job registry and the model without a separate task broker or database service.

**Follow-up** — What breaks with multiple workers? Job status, admission limits and model caches become process-specific.

### 4. Why is this a good fit for a three-panel workspace?

The left panel keeps navigation and files available. The center is the conversation. The right panel makes evidence visible next to the explanation, reducing context switches when verifying claims.

**Follow-up** — How does that translate to phones? The side panels become native dialog drawers.

### 5. What is a repository snapshot?

It is the set of admitted files, their chunks and vectors, and metadata for one resolved commit. Branch names can move, so the snapshot stores the commit explicitly.

**Follow-up** — Do existing links change after refresh? Saved answers preserve their previous commit URLs.

## GitHub ingestion

### 6. How does a pasted URL become an index?

The server validates the host and path, reads public metadata, resolves the default branch, retrieves its tree, downloads allowed blobs, creates chunks, computes embeddings and commits a snapshot.

**Follow-up** — Why resolve the branch first? Different requests must all describe the same revision.

### 7. Why use the GitHub REST API instead of checking out a repository?

The tree exposes path, type, mode and byte size before downloading content. That lets the importer filter dependencies and large objects without materializing a working directory.

**Follow-up** — What is the cost? Several network requests, rate limits and possible tree truncation.

### 8. How do you keep the amount of work bounded?

The defaults allow 500 eligible files, 160,000 bytes per file and four million accepted bytes total. A separate cap stops pathological fragmentation above 12,000 chunks.

**Follow-up** — What happens to a single large file? It is skipped. The UI's file count describes the indexed subset.

### 9. How are binary and generated files handled?

The importer allows known names and extensions, checks regular file modes, filters noisy paths and rejects invalid UTF-8, null bytes, generated markers, large lines and Git LFS pointers.

**Follow-up** — Can this reject legitimate content? Yes. A long line in a source fixture or configuration file can be excluded.

### 10. How do users see progress?

The submission returns a job ID. The browser polls for the current stage and actual completed and total units, such as downloaded paths or embedded chunks.

**Follow-up** — Why avoid a single percentage? Downloads, splitting and encoding have different costs, so counting files alone would misrepresent completion.

### 11. What happens when GitHub rejects requests?

The API maps missing repositories, rate limits, rejected tokens and redirects to actionable errors. Temporary HTTP failures receive bounded retries. A failed background import exposes its error through job status.

**Follow-up** — Can a failed refresh erase working data? A failure before the transaction commits leaves the existing snapshot available.

## RAG and language models

### 12. What is retrieval-augmented generation?

RAG finds relevant data for the current question and includes it in the model request. In GitChat, the evidence is a small set of numbered passages from a selected codebase.

**Follow-up** — Does this change model weights? No. Retrieval changes the input to inference.

### 13. Why avoid sending the entire repository to Gemini?

More text increases context usage and may hide the important implementation among irrelevant files. Selecting a small amount of evidence helps keep the request focused and inspectable.

**Follow-up** — What risk does selection create? A missed dependency or helper can lead to an incomplete explanation.

### 14. What does an LLM contribute beyond search?

Search identifies relevant passages. Gemini can summarize them, connect different files and explain control flow in language suited to the question.

**Follow-up** — What happens without credentials? GitChat labels and displays local search excerpts without generating an explanation.

### 15. Why use LangChain text splitters?

Recursive splitters provide language-specific separators and a general fallback. GitChat reuses those components while keeping retrieval and generation logic directly visible in Python.

**Follow-up** — Are chunks complete syntax trees? No. A large function can be split between passages.

### 16. Why have overlap?

If a signature is near the end of one chunk, some overlapping context can help the next chunk retain useful details. GitChat targets 850 characters with at most 120 characters of overlap.

**Follow-up** — Why not overlap everything? More duplicate text costs processing time and takes up limited prompt space.

### 17. How are line numbers calculated?

The splitter supplies an offset. The service checks the corresponding substring and counts earlier line breaks using binary search. The excerpt's newline count gives the inclusive end line.

**Follow-up** — Why not use the first text match in the whole file? Repeated blocks can occur at different positions.

### 18. How does the prompt handle follow-ups?

The last question can enrich a short retrieval query. Up to four previous same-revision turns provide conversational context. The prompt restricts factual support to the current evidence.

**Follow-up** — Why exclude old revisions? Their behavior may have changed since a refresh.

### 19. Why request structured JSON from Gemini?

The provider returns answer text, integer evidence IDs and an uncertainty flag. Pydantic validates the result. The server resolves only IDs that exist in the retrieved list.

**Follow-up** — What is the benefit over parsing generated URLs? Paths and line locations are determined by the saved snapshot.

### 20. How do you handle hallucination?

GitChat asks the model to acknowledge weak evidence and rejects confident responses with no valid citations. It exposes excerpts so users can check the reasoning themselves.

**Follow-up** — Can a cited answer still be wrong? Yes. A real passage may be irrelevant or incorrectly interpreted.

### 21. How does GitChat handle prompt injection in source files?

The system instruction treats code, metadata and earlier turns as untrusted data. The application sends excerpts separately as JSON, gives the model no execution tools and validates reference IDs.

**Follow-up** — Does a system instruction guarantee immunity? No. Restricting capabilities limits consequences if the model follows malicious text.

## Embeddings and vector search

### 22. What is an embedding?

An embedding is an ordered list of numbers representing a piece of text. Similar requests and passages often land near one another in that vector space.

**Follow-up** — What does a single dimension mean? Individual coordinates generally have no simple human-readable interpretation.

### 23. Why use MiniLM?

The selected Sentence Transformers model can run on the CPU and emits 384 numbers per passage. It is practical for small public projects and local demonstrations.

**Follow-up** — What is a weakness? General text embeddings can miss rare symbols and code-specific meaning.

### 24. Why normalize the vectors?

Dividing by vector length gives unit vectors. For two unit vectors, their dot product equals cosine similarity, so an inner-product index can compare directions.

**Follow-up** — What if only document vectors are normalized? Rankings for one nonzero query still scale together, but the scores no longer equal cosine values.

### 25. What is FAISS?

FAISS is a library for similarity search over numeric vectors. GitChat uses it to return row numbers and similarity scores for a question embedding.

**Follow-up** — Where are the file names? A parallel ordered chunk list maps every returned row to its source.

### 26. How does FAISS differ from a vector database?

A vector database can provide server-side persistence, filtering, replication and access control. FAISS provides search indexes. GitChat supplies persistence and repository filtering through SQLite and application logic.

**Follow-up** — When might a managed database help? With many independent users, replicas or large distributed indexes.

### 27. Why use IndexFlatIP?

It computes exact inner products and requires no index training. Under the repository limits, exact retrieval is simple and avoids approximation errors.

**Follow-up** — What is the search complexity? Approximately O(Nd) for N vectors and d dimensions, before reranking.

### 28. How much memory do the vectors require?

One 384-dimensional float32 vector uses 384 × 4 = 1,536 bytes. One thousand such vectors use about 1.46 MiB of raw values. The model, texts and temporary arrays add overhead.

**Follow-up** — Why cap the cache? Multiple snapshots can otherwise retain substantial memory.

### 29. How do indexes survive restarts?

SQLite stores the normalized matrix as little-endian float32 bytes with ordered JSON metadata. On demand, the service checks the data and adds the matrix into a fresh flat FAISS index.

**Follow-up** — Why avoid loading arbitrary native index files? The application can validate simple numeric arrays and avoid trusting externally supplied serialized objects.

### 30. How does the hybrid ranking work?

FAISS similarity provides the starting score. Matching symbols, file names and path terms can raise a passage. Overview questions favor introductory README passages. Tests receive less emphasis for general implementation questions.

**Follow-up** — Why hide the combined score? The combination is a heuristic for ordering and has no calibrated confidence meaning.

### 31. How would you evaluate the retriever?

Create a labeled set of questions with known files and lines at fixed commits. Measure whether the expected evidence appears among the selected passages and inspect misses by question type.

**Follow-up** — How would you evaluate the answer separately? Assess each factual claim against the cited text and track unsupported claims.

## FastAPI, persistence and security

### 32. Why FastAPI and Pydantic?

FastAPI exposes typed routes and OpenAPI documentation. Pydantic validates request lengths and IDs, handles configuration and defines model response shapes.

**Follow-up** — What is an example rejection? A whitespace-only question or a malformed repository ID yields HTTP 422.

### 33. Why does ingestion return HTTP 202?

The server can accept work before indexing finishes. The client receives a job resource and uses GET for subsequent status checks.

**Follow-up** — Where is an asynchronous error returned? In the completed job's state and error fields.

### 34. How do blocking operations coexist with asynchronous endpoints?

FastAPI handles ordinary synchronous routes and background jobs through worker threads. The chat coroutine explicitly moves retrieval and provider calls into a thread pool, leaving the event loop available for other requests.

**Follow-up** — Why limit model concurrency? Multiple simultaneous CPU batches can compete for memory and cores.

### 35. Why use SQLite?

The tool needs local persistence and atomic updates with minimal setup. SQLite meets those requirements in one file and supports foreign keys for associated records.

**Follow-up** — What is a limitation? Writes are serialized and a large multi-user service would need a different concurrency strategy.

### 36. How are repositories isolated?

The server looks up chats by both repository ID and conversation ID. Search uses an index cached by repository and version. Switching a repository remounts the React workspace.

**Follow-up** — Is knowing an ID authentication? No. GitChat has no user accounts and must stay private.

### 37. How do concurrent updates avoid lost answers?

The service rechecks the snapshot and prior conversation timestamps inside a write transaction after generation. If the state changed, the write fails with a conflict response.

**Follow-up** — Why avoid holding the write lock throughout generation? Other operations would wait for a slow external request.

### 38. How are SSRF and path traversal risks reduced?

The URL parser accepts only the GitHub host and constrained owner/name components. HTTP requests use fixed hosts and refuse redirects. Remote paths are validated database keys and never local filenames.

**Follow-up** — What happens to symlink entries? The importer accepts only regular Git blob modes.

### 39. How are credentials and source data protected?

Backend environment variables hold provider credentials. Git ignores local secrets and data. Secret-like paths and some sensitive markers are filtered. Only selected code and bounded conversation content are sent to Gemini.

**Follow-up** — Can arbitrary secrets in ordinary code still get through? Yes. Heuristics cannot guarantee detection.

## React, testing and deployment

### 40. How does React manage the workspace?

The application owns the active repository, job and health status. The workspace owns the thread, draft, selected answer, open file and drawer state. Effects fetch data and clean up requests.

**Follow-up** — What survives a refresh? SQLite snapshots and chats plus the local theme preference. Unsaved drafts are transient.

### 41. How do you render untrusted Markdown?

React Markdown is configured to skip raw HTML. Remote images are suppressed and generated links become text. The application constructs source links separately. Code is displayed with syntax highlighting.

**Follow-up** — Why disable remote images? A rendered image could trigger an unwanted third-party request.

### 42. How do you test without a Gemini key?

Tests substitute an HTTPX GitHub transport, a deterministic embedding function and a structured generation result. Temporary SQLite databases and real FAISS operations exercise storage and retrieval.

**Follow-up** — Which behavior still needs live verification? Model quality, outbound connectivity, credentials, quotas and current provider responses.

### 43. What do the browser tests cover?

Playwright drives URL entry, cancellation, errors, theme persistence, explorer navigation, README safety, Markdown, generation states, citations, export, history actions and narrow-screen drawers.

**Follow-up** — Why use both mocked and live checks? Mocked fixtures make edge cases reproducible. A live run verifies integration with the actual backend and saved data.

### 44. How does Docker Compose fit into the design?

A multi-stage frontend build serves production assets with Nginx. An internal Python container hosts FastAPI. A named volume stores the database and model cache. Only the frontend port is published to loopback.

**Follow-up** — What should be checked before claiming deployment? Build and run both images, verify routing and health, perform a real import, then confirm persistence across a restart.

### 45. What would you improve next?

Start with labeled evaluation questions and investigate retrieval misses. For larger projects, reuse unchanged embeddings by blob identity. For public deployment, prioritize identity, per-user access control, quotas, observability and durable job processing.

**Follow-up** — Which trade-off would you defend today? Exact CPU search and local storage are straightforward to explain, test and run within the project's size limits.

