"""Read public GitHub snapshots. Remote file names never become local paths."""

import hashlib
import json
import re
import time
from pathlib import PurePosixPath
from urllib.parse import quote

import httpx

from .config import Problem, Settings
from .models import File, Metadata

REPO = re.compile(
    r"https://(?:www\.)?github\.com/([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)/([a-z0-9_.-]{1,104})/?",
    re.I | re.ASCII,
)
SKIP_DIRS = set(
    """
.git .venv .idea .next .nuxt .pytest_cache .cache .ssh .aws .kube .config .env
node_modules dist build target vendor vendors generated out bin obj coverage __pycache__
venv env site-packages bower_components third_party .terraform deps .gradle .yarn
""".split()
)
SENSITIVE = re.compile(
    r"(^|[./_ -])(env|\.?envrc|secrets?|credentials?|passwords?|tokens?|"
    r"google-services|firebase-adminsdk\w*|client[-_]?secrets?|kubeconfig|"
    r"service[-_]?accounts?|private[-_]?keys?|api[-_]?keys?|id_rsa|id_ed25519|"
    r"keyfiles?|keystore|\.?npmrc|\.?netrc|authorized_keys|\.?pypirc|pem|p12|pfx|key)([./_ -]|$)",
    re.I,
)
EXCLUDE = re.compile(
    r"(\.min\.|\.bundle\.|\.generated\.|\.gen\.|\.pb\.|(^|/)(package-lock|npm-shrinkwrap|pnpm-lock|composer\.lock|bun\.lock|yarn\.lock|pipfile\.lock|go\.sum|deno\.lock|.*\.lock)(\.|$))",
    re.I,
)
LANGS = {
    "python": "py pyi",
    "javascript": "js mjs cjs jsx",
    "typescript": "ts tsx mts cts",
    "java": "java",
    "kotlin": "kt kts",
    "go": "go",
    "rust": "rs",
    "ruby": "rb",
    "c": "c h",
    "cpp": "cpp cc cxx hpp",
    "csharp": "cs",
    "php": "php",
    "swift": "swift",
    "scala": "scala",
    "dart": "dart",
    "lua": "lua",
    "r": "r",
    "elixir": "ex exs",
    "haskell": "hs",
    "sql": "sql",
    "html": "html htm",
    "css": "css",
    "scss": "scss sass",
    "vue": "vue",
    "svelte": "svelte",
    "markdown": "md mdx markdown",
    "text": "txt rst adoc",
    "yaml": "yml yaml",
    "json": "json jsonc",
    "toml": "toml",
    "xml": "xml",
    "ini": "ini cfg",
    "bash": "sh bash zsh",
    "powershell": "ps1",
    "graphql": "graphql gql",
    "protobuf": "proto",
    "clojure": "clj",
    "julia": "jl",
    "terraform": "tf",
}
EXTENSIONS = {ext: lang for lang, exts in LANGS.items() for ext in exts.split()}
FILENAMES = {
    "dockerfile": "dockerfile",
    "makefile": "makefile",
    "readme": "text",
    "gemfile": "ruby",
    "procfile": "text",
}


def parse_url(url: str) -> str:
    match = REPO.fullmatch(url.strip())
    if match:
        owner, name = match.groups()
        name = name.removesuffix(".git")
        if 0 < len(name) <= 100 and name.strip(".") and "--" not in owner:
            return f"{owner}/{name}"
    raise Problem(422, "Enter a public repository URL like https://github.com/vercel/ms.")


def repo_id(name: str) -> str:
    return hashlib.sha256(name.lower().encode()).hexdigest()[:32]


def language(path: str) -> str | None:
    parts = path.lower().split("/")
    if (
        len(path) > 500
        or len(parts) > 32
        or "\\" in path
        or any(ord(c) < 32 or ord(c) == 127 for c in path)
        or any(p in SKIP_DIRS or p in ("", ".", "..") for p in parts)
        or SENSITIVE.search(path)
        or EXCLUDE.search(path)
    ):
        return None
    return FILENAMES.get(parts[-1]) or EXTENSIONS.get(PurePosixPath(parts[-1]).suffix[1:])


def readable(raw: bytes) -> str | None:
    if b"\0" in raw:
        return None
    try:
        text = raw.decode("utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
    except UnicodeDecodeError:
        return None
    if (
        not text.strip()
        or text.startswith("version https://git-lfs.github.com/spec/")
        or re.search(r"-----BEGIN [ A-Z]*PRIVATE KEY-----", text)
        or re.search(r'(?i)"private_key"\s*:\s*"[^"]{20,}', text)
        or re.search(
            r"\b(?:gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_[a-zA-Z0-9_]{80,}|AIza[\w-]{35})\b", text
        )
        or re.search(
            r"(?i)(@generated|code generated .+do not edit|auto-generated file)",
            text[:512],
        )
        or max(map(len, text.split("\n"))) > 5000
    ):
        return None
    return text


class Github:
    def __init__(self, cfg: Settings, client: httpx.Client):
        self.cfg, self.client = cfg, client

    def request(self, path: str, *, raw=False) -> bytes:
        base = "https://raw.githubusercontent.com/" if raw else "https://api.github.com/repos/"
        headers = {"User-Agent": "GitChat-local", "Accept-Encoding": "identity"}
        token = self.cfg.github_token.get_secret_value()
        if not raw and token:
            headers["Authorization"] = f"Bearer {token}"
        limit = self.cfg.max_file_bytes if raw else 12_000_000
        for attempt in range(3):
            try:
                with self.client.stream(
                    "GET",
                    base + path,
                    headers=headers,
                    follow_redirects=False,
                    timeout=self.cfg.timeout_seconds,
                ) as res:
                    if res.status_code in (403, 429):
                        raise Problem(
                            429,
                            "GitHub limited this request. Try again later or set a backend GITHUB_TOKEN.",
                        )
                    if res.status_code == 401:
                        raise Problem(502, "GitHub rejected the configured token.")
                    if res.status_code == 409:
                        raise Problem(
                            422, "GitHub could not read a commit. The repository may be empty."
                        )
                    if res.status_code == 404:
                        raise Problem(
                            404,
                            "Repository or revision not found. Check the URL and public visibility.",
                        )
                    if res.is_redirect:
                        raise Problem(
                            422,
                            "GitHub redirected this repository. Use its current canonical URL.",
                        )
                    res.raise_for_status()
                    buf = bytearray()
                    for block in res.iter_bytes(chunk_size=65536):
                        buf.extend(block)
                        if len(buf) > limit:
                            raise Problem(
                                413,
                                "GitHub response exceeds the configured size limit.",
                            )
                    return bytes(buf)
            except httpx.HTTPError:
                if attempt == 2:
                    raise Problem(
                        502, "GitHub is unavailable or took too long. Try again."
                    ) from None
                time.sleep(0.4 * (attempt + 1))
        raise AssertionError

    def metadata(self, name: str) -> Metadata:
        info = json.loads(self.request(name))
        if info.get("private", True) or info.get("full_name", "").lower() != name.lower():
            raise Problem(
                422,
                "Only public GitHub repositories at their canonical URL are supported.",
            )
        return Metadata(
            id=repo_id(name),
            name=info["full_name"],
            description=info.get("description") or "",
            branch=info["default_branch"],
            stars=info["stargazers_count"],
            forks=info["forks_count"],
        )

    def tree(self, repo: Metadata) -> tuple[str, list[tuple[str, str]]]:
        branch = quote(repo.branch, safe="")
        if branch in {"", ".", ".."}:
            raise Problem(422, "This repository has no default branch.")
        commit = json.loads(self.request(f"{repo.name}/commits/{branch}"))["sha"]
        if not re.fullmatch("[a-f0-9]{40}", commit):
            raise Problem(502, "GitHub returned an invalid revision.")
        tree = json.loads(self.request(f"{repo.name}/git/trees/{commit}?recursive=1"))
        if tree.get("truncated"):
            raise Problem(
                413,
                "GitHub truncated this repository's file tree. Choose a smaller repository.",
            )
        files, size = [], 0
        for item in tree["tree"]:
            if item["type"] != "blob" or item.get("mode") not in ("100644", "100755"):
                continue
            lang = language(item["path"])
            if lang and 0 < item.get("size", 0) <= self.cfg.max_file_bytes:
                files.append((item["path"], lang))
                size += item["size"]
                if len(files) > self.cfg.max_files or size > self.cfg.max_repo_bytes:
                    raise Problem(
                        413,
                        f"Repository exceeds {self.cfg.max_files} files or {self.cfg.max_repo_bytes:,} supported bytes. Choose a smaller repository.",
                    )
        return commit, files

    def download(self, name: str, commit: str, item: tuple[str, str]) -> File | None:
        path, lang = item
        ref = f"{commit}/{quote(path)}"
        content = readable(self.request(f"{name}/{ref}", raw=True))
        if content:
            return File(
                path=path,
                language=lang,
                content=content,
                url=f"https://github.com/{name}/blob/{ref}",
            )
        return None
