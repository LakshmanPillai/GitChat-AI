import logging
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from threading import RLock

import numpy as np
from fastapi import BackgroundTasks

from .config import Problem, Settings
from .github import Github, repo_id
from .models import Job, Repository
from .rag import Retrieval, split
from .storage import now

log = logging.getLogger(__name__)


class Indexer:
    def __init__(self, cfg: Settings, github: Github, retrieval: Retrieval):
        self.cfg, self.github, self.rag = cfg, github, retrieval
        self.store = retrieval.store
        self.jobs: dict[str, Job] = {}
        self.lock = RLock()

    def get(self, jid: str) -> Job:
        with self.lock:
            if jid not in self.jobs:
                raise Problem(404, "Indexing job expired. Reopen the repository.")
            return self.jobs[jid].model_copy()

    def cancel(self, jid: str) -> Job:
        with self.lock:
            if self.get(jid).state == "indexing":
                self.jobs[jid].state = "cancelled"
            return self.get(jid)

    def remove(self, rid: str):
        with self.lock:
            if any(j.repo_id == rid and j.state == "indexing" for j in self.jobs.values()):
                raise Problem(409, "Cancel indexing before deleting the repository.")
            self.store.remove(rid)
            self.rag.index.cache_clear()

    def start(self, name: str, background: BackgroundTasks, refresh=False) -> Job:
        rid = repo_id(name)
        with self.lock:
            active = [j for j in self.jobs.values() if j.state == "indexing"]
            for j in active:
                if j.repo_id == rid:
                    return j.model_copy()
            job = Job(repo_id=rid)
            if not refresh and any(
                r.id == rid and r.model == self.cfg.embedding_model
                for r in self.store.repositories()
            ):
                job.state, job.stage = "ready", "Loaded from cache"
            elif len(active) >= 2:
                raise Problem(429, "Two repositories are indexing. Please retry shortly.")
            else:
                background.add_task(self.run, job, name)
            if len(self.jobs) >= 100:
                self.jobs.pop(next(k for k, v in self.jobs.items() if v.state != "indexing"))
            self.jobs[job.id] = job
            return job.model_copy()

    def update(self, job, stage, done=0, total=0):
        with self.lock:
            if job.state == "cancelled":
                raise Problem(409, "Indexing cancelled.")
            job.stage, job.done, job.total = stage, done, total

    def run(self, job: Job, name: str):
        try:
            repo = self.github.metadata(name)
            self.update(job, "Reading file tree")
            commit, items = self.github.tree(repo)
            files = []
            size = 0
            self.update(job, "Downloading files", 0, len(items))

            def fetch(item):
                if job.state == "indexing":
                    return self.github.download(repo.name, commit, item)

            with ThreadPoolExecutor(max_workers=6) as pool:
                futures = [pool.submit(fetch, item) for item in items]
                try:
                    for i, future in enumerate(as_completed(futures), 1):
                        file = future.result()
                        self.update(job, "Downloading files", i, len(items))
                        if file:
                            size += len(file.content.encode())
                            if size > self.cfg.max_repo_bytes:
                                raise Problem(
                                    413,
                                    "Repository exceeds the configured download limit.",
                                )
                            files.append(file)
                finally:
                    for future in futures:
                        future.cancel()
            if not files:
                raise Problem(
                    422,
                    "No supported, readable files were found within the size limits.",
                )
            files.sort(key=lambda f: f.path)
            chunks = []
            for i, file in enumerate(files, 1):
                self.update(job, "Splitting source files", i, len(files))
                chunks.extend(split(file, self.cfg))
                if len(chunks) > 12000:
                    raise Problem(413, "Too many code chunks. Choose a smaller repository.")
            blocks = []
            self.update(job, "Preparing CPU embeddings", 0, len(chunks))
            for i in range(0, len(chunks), 32):
                batch = chunks[i : i + 32]
                blocks.append(self.rag.encoder.encode([c.path + "\n" + c.text for c in batch]))
                self.update(job, "Embedding chunks", i + len(batch), len(chunks))
            snapshot = Repository(
                **repo.model_dump(),
                commit=commit,
                indexed_at=now(),
                files=len(files),
                chunks=len(chunks),
                model=self.cfg.embedding_model,
                languages=dict(Counter(f.language for f in files).most_common()),
                readme=next(
                    (f.path for f in files if f.path.lower().split(".")[0] == "readme"),
                    None,
                ),
            )
            with self.lock:
                self.update(job, "Saving index")
                self.store.save(snapshot, files, chunks, np.concatenate(blocks))
                self.rag.index(job.repo_id, snapshot.indexed_at)
                job.state, job.stage = "ready", "Ready"
        except Exception as exc:
            if not isinstance(exc, Problem):
                log.error("Indexing failure (%s)", type(exc).__name__)
            with self.lock:
                if job.state != "cancelled":
                    job.state = "error"
                    job.error = (
                        exc.detail
                        if isinstance(exc, Problem)
                        else "Indexing failed. Check the embedding model and GitHub connection."
                    )
