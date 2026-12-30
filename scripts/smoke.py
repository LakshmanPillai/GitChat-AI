"""Opt-in integration check. Sends a public repository question to configured Gemini."""

import sys
import time

import httpx


def main():
    url = sys.argv[1] if len(sys.argv) > 1 else "https://github.com/vercel/ms"
    with httpx.Client(base_url="http://127.0.0.1:8000/api/", timeout=120) as client:
        health = client.get("health").raise_for_status().json()
        print(health)
        job = client.post("repos", json={"url": url}).raise_for_status().json()
        last = ""
        while job["state"] == "indexing":
            if job["stage"] != last:
                last = job["stage"]
                print(last)
            time.sleep(1)
            job = client.get("jobs/" + job["id"]).raise_for_status().json()
        assert job["state"] == "ready", job
        path = "repos/" + job["repo_id"]
        repo = client.get(path).raise_for_status().json()
        print(
            repo["name"],
            repo["commit"],
            repo["files"],
            "files",
            repo["chunks"],
            "chunks",
        )
        tree = client.get(path + "/tree").raise_for_status().json()
        assert len(tree) == repo["files"]
        question = "What does this repository do? Give a short usage example based on the source."
        res = client.post(path + "/chat", json={"question": question})
        if res.is_error:
            print(res.status_code, res.json()["detail"])
        chat = res.raise_for_status().json()
        turn = chat["turns"][0]
        print(turn["mode"], turn["answer"][:700])
        assert turn["mode"] == health["mode"] and turn["sources"]
        for s in turn["sources"]:
            content = (
                client.get(path + "/file", params={"path": s["path"]})
                .raise_for_status()
                .json()["content"]
            )
            assert s["text"] in "\n".join(content.split("\n")[s["start"] - 1 : s["end"]])
            print(s["url"])


if __name__ == "__main__":
    main()
