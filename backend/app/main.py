import logging
import time
from collections import deque
from contextlib import asynccontextmanager
from threading import BoundedSemaphore
from typing import Annotated

import httpx
from fastapi import APIRouter, BackgroundTasks, FastAPI, Path, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .config import Problem, Settings
from .generation import answer
from .github import Github, language, parse_url
from .indexing import Indexer
from .models import (
    Chat,
    Conversation,
    File,
    FileInfo,
    Job,
    Metadata,
    Question,
    Repository,
    Url,
)
from .rag import Encoder, Retrieval
from .storage import Storage

ID = Annotated[str, Path(pattern=r"^[a-f0-9]{32}$")]
log = logging.getLogger(__name__)


def error(code, detail):
    return JSONResponse({"detail": detail}, status_code=code)


def create_app(cfg: Settings | None = None, client=None, encoder=None):
    cfg = cfg or Settings()
    client = client or httpx.Client(limits=httpx.Limits(max_connections=16))
    gh = Github(cfg, client)
    store = Storage(cfg.data_dir)
    rag = Retrieval(store, encoder or Encoder(cfg), cfg)
    jobs = Indexer(cfg, gh, rag)
    chat_slots = BoundedSemaphore(3)
    requests = deque()

    @asynccontextmanager
    async def lifespan(app):
        yield
        client.close()

    app = FastAPI(title="GitChat", version="1.0.0", lifespan=lifespan)
    api = APIRouter(prefix="/api")
    origins = [o.strip() for o in cfg.origins.split(",")]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Content-Type"],
    )
    app.add_middleware(
        TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
    )

    @app.middleware("http")
    async def limits(request: Request, call_next):
        if request.method in ("POST", "DELETE"):
            origin = request.headers.get("origin")
            if origin and origin not in origins and origin != str(request.base_url).rstrip("/"):
                return error(403, "Origin not allowed.")
            size = request.headers.get("content-length", "0")
            if (
                "transfer-encoding" in request.headers
                or len(size) > 8
                or not size.isdecimal()
                or int(size) > 24000
            ):
                return error(413, "Request body too large.")
            now = time.monotonic()
            while requests and requests[0] < now - 60:
                requests.popleft()
            if len(requests) >= 45:
                return error(429, "Too many requests. Wait a minute and retry.")
            requests.append(now)
        result = await call_next(request)
        result.headers["X-Content-Type-Options"] = "nosniff"
        result.headers["Cache-Control"] = "no-store"
        return result

    @app.exception_handler(Problem)
    async def known_error(request, exc):
        return error(exc.status, exc.detail)

    @app.exception_handler(RequestValidationError)
    async def bad_input(request, exc):
        return error(422, "Invalid request. Check the URL, IDs and question length.")

    @app.exception_handler(Exception)
    async def unknown_error(request, exc):
        log.error("Request failed (%s)", type(exc).__name__)
        return error(500, "An unexpected server error occurred.")

    @api.get("/health")
    def health() -> dict[str, str]:
        return {
            "status": "ok",
            "mode": "gemini" if cfg.gemini_api_key.get_secret_value() else "search",
            "model": cfg.gemini_model,
        }

    @api.post("/validate")
    def validate(body: Url) -> Metadata:
        return gh.metadata(parse_url(body.url))

    @api.get("/repos")
    def repositories() -> list[Repository]:
        return store.repositories()

    @api.post("/repos", status_code=202)
    def ingest(body: Url, background: BackgroundTasks) -> Job:
        return jobs.start(parse_url(body.url), background)

    @api.get("/jobs/{jid}")
    def status(jid: ID) -> Job:
        return jobs.get(jid)

    @api.delete("/jobs/{jid}")
    def cancel(jid: ID) -> Job:
        return jobs.cancel(jid)

    @api.get("/repos/{rid}")
    def metadata(rid: ID) -> Repository:
        return store.repo(rid)

    @api.delete("/repos/{rid}", status_code=204)
    def delete_index(rid: ID):
        jobs.remove(rid)
        return Response(status_code=204)

    @api.post("/repos/{rid}/refresh", status_code=202)
    def refresh(rid: ID, background: BackgroundTasks) -> Job:
        return jobs.start(store.repo(rid).name, background, True)

    @api.get("/repos/{rid}/tree")
    def tree(rid: ID) -> list[FileInfo]:
        return store.tree(rid)

    @api.get("/repos/{rid}/file")
    def file(rid: ID, path: str = Query(min_length=1, max_length=500)) -> File:
        if not language(path):
            raise Problem(422, "Unsupported file path.")
        return store.file(rid, path)

    @api.get("/repos/{rid}/chats")
    def history(rid: ID) -> list[Conversation]:
        return store.history(rid)

    @api.get("/repos/{rid}/chats/{cid}")
    def conversation(rid: ID, cid: ID) -> Chat:
        return store.chat(rid, cid)

    @api.delete("/repos/{rid}/chats/{cid}", status_code=204)
    def remove_chat(rid: ID, cid: ID):
        store.clear(rid, cid)
        return Response(status_code=204)

    @api.delete("/repos/{rid}/chats", status_code=204)
    def clear_history(rid: ID):
        store.clear(rid)
        return Response(status_code=204)

    @api.post("/repos/{rid}/chat")
    async def ask(rid: ID, body: Question, request: Request) -> Chat:
        if not chat_slots.acquire(blocking=False):
            raise Problem(429, "All answer slots are occupied. Please retry shortly.")
        try:
            repo = store.repo(rid)
            chat = store.chat(rid, body.conversation_id) if body.conversation_id else None
            turns = chat.turns if chat else []
            if body.regenerate:
                if not turns or body.question != turns[-1].question:
                    raise Problem(409, "Only the last question can be regenerated.")
                turns = turns[:-1]
            if len(turns) >= 100:
                raise Problem(409, "Start a new conversation after 100 questions.")
            sources = await run_in_threadpool(rag.search, repo, body.question, turns)
            if await request.is_disconnected():
                raise Problem(499, "Cancelled.")
            turn = await run_in_threadpool(answer, cfg, repo, body.question, turns, sources)
            if await request.is_disconnected():
                raise Problem(499, "Cancelled.")
            return store.append(repo, chat, turn, body.regenerate)
        finally:
            chat_slots.release()

    app.include_router(api)
    return app


app = create_app()
