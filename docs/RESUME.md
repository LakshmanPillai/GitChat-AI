# GitChat — AI-Powered Codebase Assistant

Built a full-stack developer tool that indexes public GitHub repositories and answers natural-language questions with commit-specific source citations.

**Technology stack** — Python, FastAPI, Pydantic, HTTPX, GitHub REST API, Google Gemini, LangChain, Sentence Transformers, FAISS, SQLite, React, TypeScript, Vite, Tailwind CSS, Pytest, Playwright, Docker and GitHub Actions.

- Implemented a repository ingestion service with default-branch discovery, bounded concurrent downloads, sensitive-file filtering, progress reporting and transactional refreshes.
- Developed a retrieval-augmented generation pipeline using language-aware chunking, normalized MiniLM embeddings, FAISS similarity search and Gemini structured responses.
- Built a responsive React workspace with repository-scoped chat history, syntax-highlighted file exploration, line-level citations and Markdown export.
- Automated backend and browser regression checks with Pytest and Playwright, configured continuous integration, and validated live GitHub ingestion and Gemini generation.

