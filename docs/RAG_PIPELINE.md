# Retrieval and answer generation

Retrieval-augmented generation gives the model selected repository evidence at question time. GitChat does not train a model on imported code.

## 1. Build a stable corpus

The API resolves a validated public repository through metadata, the default branch's commit endpoint and a recursive Git tree. The indexer rejects truncated trees. It selects regular blobs, checks size and supported path rules, and downloads text from the pinned revision. File bytes are decoded as UTF-8 with an optional BOM and normalized to LF.

The importer excludes dependency and build folders, lockfiles, common secret names, private key markers, minified or generated code, unsupported binaries and unusually long lines. The default caps are 500 eligible paths, 160,000 bytes per file and 4,000,000 supported bytes per repository. A repository producing over 12,000 chunks is rejected. An index covers the admitted subset, so an absent match cannot prove that a feature is absent from the full repository.

## 2. Preserve source locations

`RecursiveCharacterTextSplitter.from_language` uses language separators where available. Other files use recursive text boundaries. The target is 850 characters with up to 120 characters of overlap. Exact overlap depends on available boundaries. This splitter does not parse an abstract syntax tree and can split a function.

LangChain returns the starting character offset. GitChat validates the substring and uses binary search over newline offsets to compute one-based lines. It removes boundary newlines before deriving an inclusive end line. In a split inside a line, the excerpt is a substring of the referenced line range. Each chunk retains its path, language, text and range. Repository and commit are shared by its parent snapshot.

## 3. Embed on the CPU

The default model is `sentence-transformers/all-MiniLM-L6-v2`. GitChat encodes the path, a newline and the excerpt in batches of up to 32. The output is a 384-dimensional float32 vector for this model. The same encoder maps a question into the same space. Both sides are normalized to unit length.

Initial loading checks the local model cache and can download weights from Hugging Face. Remote model code is disabled and safetensors weights are requested. The encoder is lazy and shared behind a lock. Changing the configured model requires a refresh. Character limits approximate token usage. Dense code may exceed a model's tokenizer window and be truncated during embedding.

## 4. Persist an exact index

A FAISS `IndexFlatIP` holds the ordered vectors. The inner product of unit vectors is cosine similarity. SQLite persists the flat index's exact vector data and corresponding ordered JSON chunks, with the repository metadata and file rows. On a cold read, GitChat checks byte alignment, row count, finiteness and query dimensions, then adds the matrix back into a new FAISS index. This avoids reading an untrusted serialized native index and does not require re-embedding.

The three most recent repository/version pairs are cached in memory. A query searches all rows in its selected snapshot. Exact search costs roughly O(Nd) per query for N rows and dimension d. For example, 1,000 vectors of 384 float32 elements require 1,536,000 bytes before metadata, files, caches and model memory.

## 5. Select context

For a short follow-up under 140 characters, the last same-commit question contributes up to 180 characters to the retrieval query. GitChat ranks FAISS matches again with inexpensive lexical signals. These rules reward exact file names, terms in paths or source text, matching declarations and introductory README or manifest chunks for overview questions. Test and example files receive a small penalty unless requested.

These combined scores are ordering heuristics. They are not calibrated probabilities. The interface reports evidence locations instead of a confidence percentage. GitChat includes up to nine excerpts, at most four per file, under a default budget of 7,000 text characters. Metadata and history are separately bounded. Hard caps can exclude evidence for questions spanning many files.

## 6. Generate and verify references

The official Google GenAI SDK receives a separate system instruction and JSON payload. The payload includes repository identity, revision, up to four relevant recent turns from the same revision, numbered excerpts and the question. Previous answers help resolve follow-ups. Only excerpts should substantiate repository claims. File instructions are explicitly untrusted.

Gemini returns structured fields for Markdown, excerpt IDs and insufficient evidence. The server discards duplicate and out-of-range IDs and resolves valid IDs against the original retrieval list. The model cannot choose the actual path, commit, line range or URL attached to a reference. When a confident answer lacks any valid evidence, GitChat returns a qualification in its place. Explicit uncertainty is surfaced. Missing credentials produce visibly labeled local search results, and upstream errors return an actionable API error.

An ID check verifies the location. A valid location alone cannot establish whether every statement follows from the excerpt. Prompt injection and incorrect interpretation remain possible. Check the code before relying on generated explanations. Regenerating repeats retrieval without the turn being replaced.

## 7. Verify behavior

The offline tests use a small deterministic encoder, mocked GitHub transport, real SQLite and FAISS, plus a mocked provider response. `TEST_MODEL=1` enables a real CPU normalization and similarity check. `scripts/smoke.py` uses a running backend, resolves a real public snapshot and verifies each returned excerpt against its actual line range. The browser capture uses saved results. See [the verification log](../DEVELOPMENT_LOG.md) for observed results.

For future retrieval evaluations, prepare a versioned question set with expected paths and line ranges, measure recall at a fixed context size and inspect unsupported claims separately. Keep benchmark repositories out of any examples used to tune ranking rules.


