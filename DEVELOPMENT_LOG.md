# Development and verification log

## Scope and decisions

The workspace began with no application code. The implementation plan was to establish the local Python and Node environments, implement and exercise repository ingestion and retrieval, connect Gemini, build the React workspace, test the complete flow, then package and document local operation.

- Chose Python 3.11 from the installed interpreters and created a project virtual environment. Frontend packages are installed in `frontend/node_modules`. The project has a Git working tree. No remote was configured and nothing was published.
- Used the supplied local credential in the ignored backend environment file. The template and browser contain no real keys. The initial local credential file remains ignored and untouched. GitHub worked without an optional token.
- Chose SQLite with JSON metadata and numeric vectors, a bounded cache of FAISS indexes, and one FastAPI process. Local operation requires no external database or container runtime.
- Used a restrained green accent, a custom SVG logo and branch diagram, locally bundled Inter, light and dark palettes, native modal dialogs, and mobile drawers.
- Implemented the search-only path for installations without Gemini credentials. Model/provider errors are reported to the user.

## Live integration

| Check | Observed outcome |
| --- | --- |
| GitHub metadata and ingestion | `vercel/ms` at `4ff48cec099f0514c3e9bbca18706c9c21122bfb` indexed 16 files and 78 chunks. |
| Second repository | `pallets/flask` at `49943b5a94413a530761350f04e896f76e8d620e` indexed 216 files and 1,903 chunks. |
| Embedding and retrieval | Loaded `all-MiniLM-L6-v2` on CPU. Verified 384-dimensional normalized output, related-text similarity and FAISS retrieval. |
| Gemini | A live `gemini-2.5-flash` response explained the millisecond utility. It cited three README passages. A follow-up about invalid input was regenerated and cited `src/index.ts` lines 64–84. |
| Persistence | Reopened both repository trees and the two-turn conversation after a full launcher restart. Verified each of the four stored excerpts occurs inside its reported line range. |
| Windows launchers | `setup.bat` completed, `start.bat` served ports 5173 and 8000, `stop.bat` shut down both listeners, and a second start succeeded. |
| Browser | Inspected Chrome screenshots of the entry screen, workspace, live chat, dark mode and mobile references at 1440 × 900 and 390 × 844. The phone regression check also used 375 × 812. |

Only the saved sample conversation and live smoke workflow used real generated output. The deterministic API and UI regression suites use test doubles and temporary data.

## Test and build results

| Verification | Result |
| --- | --- |
| `python -m pip check` in the backend environment | No broken requirements |
| Ruff lint and format checks | Passed |
| `python -m pytest -q` | 52 passed, 1 optional model test skipped |
| Full Pytest run with `TEST_MODEL=1` | 53 passed, including the actual CPU model |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, Vite generated `frontend/dist` |
| Playwright with `LIVE_CAPTURE=1` | 5 passed, comprising four simulated API workflows and one real local snapshot and screenshot workflow |
| Compose and Actions configuration | Both YAML files parsed successfully. Docker was unavailable. Container builds and cloud CI execution remain unverified. |

## Issues found and resolved

- Corrected syntax highlighter declaration loading and the Inter stylesheet path during the first production build.
- An initial Gemini follow-up offered a TypeScript example with an incompatible argument. Improved retrieval using exact paths and declaration matches and instructed the provider to check guards and signatures. Regeneration returned an empty-string example and the correct guard range. This individual result does not establish general answer accuracy.
- Expanded highlighting support, mapped short language identifiers to registered grammars and disabled automatic guessing for unsupported labels. Explicit Vite dependency discovery prevented an initial workspace load from being interrupted by a development-server refresh. Re-ran all five browser checks.
- Added tests for private repositories, cancellation, malformed vector data and persistence across API instances. Validation fails closed on corrupt numeric buffers.

## Remaining limitations

First-time model loading and larger CPU indexing jobs take time. Retrieval is bounded and can miss context. Verify generated claims against their excerpts. Browser stop controls cannot undo a request already sent to a provider. Background jobs are process-local. This project is intended for a private machine or protected single-user deployment. No cloud services, paid resources or public repositories were created.

