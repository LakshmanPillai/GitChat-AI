import os
import sqlite3

import httpx
import numpy as np
import pytest
from app.config import Problem
from app.github import Github, language, readable
from app.indexing import Indexer
from app.main import create_app
from app.rag import Encoder, Retrieval
from app.storage import Storage
from fastapi import BackgroundTasks
from fastapi.testclient import TestClient
from test_pipeline import Remote, TinyEncoder, ingest, settings


@pytest.mark.skipif(os.getenv("TEST_MODEL") != "1", reason="Set TEST_MODEL=1 to use MiniLM")
def test_real_encoder(tmp_path):
    cfg = settings(tmp_path)
    encoder = Encoder(cfg)
    vectors = encoder.encode(
        [
            "parse a time string into milliseconds",
            "convert duration to milliseconds",
            "paint a landscape",
        ]
    )
    assert vectors.shape == (3, 384)
    assert np.allclose(np.linalg.norm(vectors, axis=1), 1.0, atol=1e-5)
    assert vectors[0] @ vectors[1] > vectors[0] @ vectors[2]


def test_jobs_and_cancel(tmp_path):
    cfg = settings(tmp_path)
    background = BackgroundTasks()
    with httpx.Client(transport=httpx.MockTransport(Remote())) as client:
        indexer = Indexer(
            cfg, Github(cfg, client), Retrieval(Storage(tmp_path), TinyEncoder(), cfg)
        )
        a = indexer.start("example/a", background)
        assert indexer.start("example/A", background).id == a.id
        indexer.start("example/b", background)
        with pytest.raises(Problem) as exc:
            indexer.start("example/c", background)
        assert exc.value.status == 429
        assert indexer.cancel(a.id).state == "cancelled"
        assert indexer.start("example/a", background).id != a.id


def test_private_repo_and_extra_filters(tmp_path):
    for path in (
        "config/clientSecret.json",
        "google-services.json",
        "demo/firebase-adminsdk.json",
        "prod.kubeconfig.yml",
    ):
        assert language(path) is None
    assert readable(b'{"private_key":"' + b"x" * 40 + b'"}') is None

    def remote(req):
        return httpx.Response(200, json={"private": True})

    with httpx.Client(transport=httpx.MockTransport(remote)) as client:
        with pytest.raises(Problem) as exc:
            Github(settings(tmp_path), client).metadata("example/private")
        assert exc.value.status == 422


def test_invalid_vectors_and_restart(tmp_path):
    cfg = settings(tmp_path)

    def server():
        return TestClient(
            create_app(cfg, httpx.Client(transport=httpx.MockTransport(Remote())), TinyEncoder())
        )

    with server() as client:
        base = ingest(client)
    with server() as client:
        assert client.post(base + "/chat", json={"question": "login"}).status_code == 200
    with sqlite3.connect(tmp_path / "gitchat.sqlite3") as db:
        db.execute("UPDATE repositories SET vectors=?", (b"broken!",))
    with server() as client:
        assert client.post(base + "/chat", json={"question": "login"}).status_code == 409
