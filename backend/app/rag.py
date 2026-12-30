import os
import re
from bisect import bisect_right
from functools import lru_cache
from threading import Lock
from urllib.parse import quote

import faiss
import numpy as np
from langchain_text_splitters import Language, RecursiveCharacterTextSplitter

from .config import Problem, Settings
from .models import Chunk, File, Repository, Source, Turn
from .storage import Storage


def split(file: File, cfg: Settings) -> list[Chunk]:
    options = dict(
        chunk_size=cfg.chunk_size,
        chunk_overlap=cfg.chunk_overlap,
        add_start_index=True,
        strip_whitespace=False,
    )
    try:
        lang = {"javascript": "js", "typescript": "ts"}.get(file.language, file.language)
        splitter = RecursiveCharacterTextSplitter.from_language(Language(lang), **options)
    except ValueError:
        splitter = RecursiveCharacterTextSplitter(**options)
    breaks = [i for i, c in enumerate(file.content) if c == "\n"]
    chunks = []
    for doc in splitter.create_documents([file.content]):
        raw = doc.page_content
        if not raw.strip():
            continue
        offset = doc.metadata["start_index"]
        if offset < 0 or not file.content.startswith(raw, offset):
            raise Problem(422, "Could not align a chunk with the original source.")
        body = raw.strip("\n")
        offset += len(raw) - len(raw.lstrip("\n"))
        first = bisect_right(breaks, offset) + 1
        chunks.append(
            Chunk(
                path=file.path,
                language=file.language,
                start=first,
                end=first + body.count("\n"),
                text=body,
            )
        )
    return chunks


class Encoder:
    def __init__(self, cfg: Settings):
        self.name = cfg.embedding_model
        self.model = None
        self.lock = Lock()

    def encode(self, texts: list[str]) -> np.ndarray:
        with self.lock:
            if self.model is None:
                os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
                os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
                import torch
                from sentence_transformers import SentenceTransformer

                torch.set_num_threads(min(4, os.cpu_count() or 1))
                options = dict(
                    device="cpu",
                    trust_remote_code=False,
                    model_kwargs={"use_safetensors": True},
                )
                try:
                    self.model = SentenceTransformer(self.name, local_files_only=True, **options)
                except (OSError, ValueError):
                    try:
                        self.model = SentenceTransformer(self.name, **options)
                    except Exception:
                        raise Problem(
                            503,
                            "Unable to load the embedding model. Check Hugging Face connectivity and retry.",
                        ) from None
            return self.model.encode(
                texts,
                normalize_embeddings=True,
                show_progress_bar=False,
                convert_to_numpy=True,
            ).astype("float32")


class Retrieval:
    def __init__(self, store: Storage, encoder: Encoder, cfg: Settings):
        self.store, self.encoder, self.cfg = store, encoder, cfg
        self.index = lru_cache(maxsize=3)(self._index)

    def _index(self, rid: str, version: str):
        repo = self.store.repo(rid)
        if repo.indexed_at != version:
            raise Problem(409, "Repository changed. Try again.")
        chunks, matrix = self.store.vectors(repo)
        index = faiss.IndexFlatIP(matrix.shape[1])
        index.add(matrix)
        return chunks, index

    def search(self, repo: Repository, question: str, history: list[Turn]) -> list[Source]:
        if repo.model != self.cfg.embedding_model:
            raise Problem(409, "Embedding model changed. Refresh the repository.")
        query = question
        if history and len(question) < 140 and history[-1].commit == repo.commit:
            query += "\nPrevious question: " + history[-1].question[:180]
        chunks, index = self.index(repo.id, repo.indexed_at)
        vec = self.encoder.encode([query])
        if vec.shape[1] != index.d:
            raise Problem(409, "Embedding dimensions changed. Refresh the repository.")
        scores, ids = index.search(vec, index.ntotal)
        terms = {
            s.strip(".") for s in re.findall(r"[\w.]{3,}", question.lower()) if s.strip(".")
        } - set(
            "the how does this use and for what with from where are which code explain about file can project repository".split()
        )
        overview = bool(
            re.search(
                r"\b(overview|what does|architecture|install|run|start|technologies|purpose|setup)\b",
                question,
                re.I,
            )
        )

        declarations = re.compile(
            r"\b(?:class|function|def|func|fn|interface|const|type|struct)\s+(\w+)"
        )

        def rank(pair):
            score, i = pair
            chunk = chunks[i]
            path = chunk.path.lower()
            if overview and path.rsplit("/", 1)[-1] in (
                "readme.md",
                "readme.rst",
                "package.json",
                "pyproject.toml",
                "readme",
            ):
                score += 0.30 if chunk.start == 1 else 0.09
            if path in question.lower() or path.split("/")[-1] in terms:
                score += 0.29
            elif any(word in path for word in terms):
                score += 0.16
            body = chunk.text.lower()
            if terms.intersection(declarations.findall(body)):
                score += 0.38
            score += min(0.22, sum(0.06 for word in terms if word in body))
            if re.search(r"(^|[./])(tests?|spec|docs|examples)[./]", path) and not re.search(
                r"test|docs|examples", question, re.I
            ):
                score -= 0.08
            return score

        sources: list[Source] = []
        remaining = self.cfg.context_chars
        for _, i in sorted(zip(scores[0], ids[0], strict=True), key=rank, reverse=True):
            chunk = chunks[i]
            if len(chunk.text) > remaining or sum(s.path == chunk.path for s in sources) >= 4:
                continue
            url = f"https://github.com/{repo.name}/blob/{repo.commit}/{quote(chunk.path)}#L{chunk.start}-L{chunk.end}"
            sources.append(Source(**chunk.model_dump(), url=url))
            remaining -= len(chunk.text)
            if len(sources) == 9:
                break
        return sources
