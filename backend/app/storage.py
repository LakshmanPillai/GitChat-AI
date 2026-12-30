"""SQLite is the source of truth for snapshots and chats."""

import json
import sqlite3
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

import numpy as np

from .config import Problem
from .models import Chat, Chunk, Conversation, File, FileInfo, Repository, Turn, uid


def now():
    return datetime.now(UTC).isoformat()


class Storage:
    def __init__(self, directory: Path):
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "gitchat.sqlite3"
        with self.db() as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS repositories(
                    id TEXT PRIMARY KEY, metadata TEXT NOT NULL, chunks TEXT NOT NULL,
                    vectors BLOB NOT NULL, updated TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS files(
                    repo TEXT REFERENCES repositories ON DELETE CASCADE,
                    path TEXT, language TEXT, content TEXT, url TEXT, PRIMARY KEY(repo,path));
                CREATE TABLE IF NOT EXISTS chats(
                    id TEXT PRIMARY KEY, repo TEXT REFERENCES repositories ON DELETE CASCADE,
                    title TEXT, updated TEXT, turns TEXT);
                CREATE INDEX IF NOT EXISTS history ON chats(repo,updated DESC);
            """)

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    def save(
        self,
        repo: Repository,
        files: list[File],
        chunks: list[Chunk],
        matrix: np.ndarray,
    ):
        with self.db() as db:
            db.execute(
                """INSERT INTO repositories VALUES(?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET metadata=excluded.metadata, chunks=excluded.chunks,
                vectors=excluded.vectors, updated=excluded.updated""",
                (
                    repo.id,
                    repo.model_dump_json(),
                    json.dumps([c.model_dump() for c in chunks]),
                    matrix.astype("<f4", copy=False).tobytes(),
                    repo.indexed_at,
                ),
            )
            db.execute("DELETE FROM files WHERE repo=?", (repo.id,))
            db.executemany(
                "INSERT INTO files VALUES(?,?,?,?,?)",
                [(repo.id, f.path, f.language, f.content, f.url) for f in files],
            )

    def repositories(self) -> list[Repository]:
        with self.db() as db:
            return [
                Repository.model_validate_json(r[0])
                for r in db.execute("SELECT metadata FROM repositories ORDER BY updated DESC")
            ]

    def repo(self, rid: str) -> Repository:
        with self.db() as db:
            row = db.execute("SELECT metadata FROM repositories WHERE id=?", (rid,)).fetchone()
            if not row:
                raise Problem(404, "Repository is not indexed.")
            return Repository.model_validate_json(row[0])

    def remove(self, rid: str):
        with self.db() as db:
            if not db.execute("DELETE FROM repositories WHERE id=?", (rid,)).rowcount:
                raise Problem(404, "Repository is not indexed.")

    def tree(self, rid: str) -> list[FileInfo]:
        self.repo(rid)
        with self.db() as db:
            return [
                FileInfo(**r)
                for r in db.execute(
                    "SELECT path,language FROM files WHERE repo=? ORDER BY path", (rid,)
                )
            ]

    def file(self, rid: str, path: str) -> File:
        with self.db() as db:
            row = db.execute(
                "SELECT path,language,content,url FROM files WHERE repo=? AND path=?",
                (rid, path),
            ).fetchone()
            if not row:
                raise Problem(404, "This file isn't in the index.")
            return File(**row)

    def vectors(self, repo: Repository) -> tuple[list[Chunk], np.ndarray]:
        with self.db() as db:
            row = db.execute(
                "SELECT chunks,vectors FROM repositories WHERE id=? AND updated=?",
                (repo.id, repo.indexed_at),
            ).fetchone()
        if not row:
            raise Problem(409, "Index changed. Reopen the repository.")
        chunks = [Chunk(**c) for c in json.loads(row[0])]
        if not row[1] or len(row[1]) % 4:
            raise Problem(409, "Invalid vector data. Refresh this repository.")
        vectors = np.frombuffer(row[1], dtype="<f4")
        if (
            not chunks
            or len(chunks) != repo.chunks
            or vectors.size % len(chunks)
            or not np.isfinite(vectors).all()
        ):
            raise Problem(409, "Invalid vector data. Refresh this repository.")
        return chunks, vectors.reshape(len(chunks), -1)

    def history(self, rid: str) -> list[Conversation]:
        self.repo(rid)
        with self.db() as db:
            return [
                Conversation(**r)
                for r in db.execute(
                    "SELECT id,title,updated FROM chats WHERE repo=? ORDER BY updated DESC",
                    (rid,),
                )
            ]

    def chat(self, rid: str, cid: str) -> Chat:
        with self.db() as db:
            row = db.execute("SELECT * FROM chats WHERE repo=? AND id=?", (rid, cid)).fetchone()
            if not row:
                raise Problem(404, "Conversation not found in this repository.")
            return Chat(
                id=cid,
                title=row["title"],
                updated=row["updated"],
                turns=json.loads(row["turns"]),
            )

    def append(self, repo: Repository, chat: Chat | None, turn: Turn, regenerate: bool) -> Chat:
        previous = chat.updated if chat else None
        chat = chat or Chat(id=uid(), title=turn.question[:75], updated="", turns=[])
        chat.updated = now()
        if regenerate:
            chat.turns.pop()
        chat.turns.append(turn)
        turns = json.dumps([t.model_dump() for t in chat.turns])
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            if not db.execute(
                "SELECT 1 FROM repositories WHERE id=? AND updated=?",
                (repo.id, repo.indexed_at),
            ).fetchone():
                raise Problem(409, "Index changed during this answer. Ask again.")
            if previous:
                if not db.execute(
                    "UPDATE chats SET turns=?,updated=? WHERE repo=? AND id=? AND updated=?",
                    (turns, chat.updated, repo.id, chat.id, previous),
                ).rowcount:
                    raise Problem(409, "Conversation changed. Reopen it to continue.")
            else:
                db.execute(
                    "INSERT INTO chats VALUES(?,?,?,?,?)",
                    (chat.id, repo.id, chat.title, chat.updated, turns),
                )
        return chat

    def clear(self, rid: str, cid: str | None = None):
        self.repo(rid)
        with self.db() as db:
            if not cid:
                db.execute("DELETE FROM chats WHERE repo=?", (rid,))
            elif not db.execute("DELETE FROM chats WHERE repo=? AND id=?", (rid, cid)).rowcount:
                raise Problem(404, "Conversation not found.")
