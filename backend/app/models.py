from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator


def uid() -> str:
    return uuid4().hex


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Url(Input):
    url: str = Field(min_length=1, max_length=250)


class Question(Input):
    question: str = Field(min_length=1, max_length=3000)
    conversation_id: str | None = Field(None, pattern=r"^[a-f0-9]{32}$")
    regenerate: bool = False

    @field_validator("question")
    @classmethod
    def printable(cls, value):
        if "\x00" in value:
            raise ValueError("Invalid question")
        return value


class Metadata(BaseModel):
    id: str
    name: str
    description: str
    branch: str
    stars: int
    forks: int


class Repository(Metadata):
    commit: str
    indexed_at: str
    files: int
    chunks: int
    languages: dict[str, int]
    readme: str | None
    model: str


class Job(BaseModel):
    id: str = Field(default_factory=uid)
    repo_id: str
    state: Literal["indexing", "ready", "error", "cancelled"] = "indexing"
    stage: str = "Reading repository"
    done: int = 0
    total: int = 0
    error: str | None = None


class FileInfo(BaseModel):
    path: str
    language: str


class File(FileInfo):
    content: str
    url: str


class Chunk(FileInfo):
    start: int
    end: int
    text: str


class Source(Chunk):
    url: str


class Turn(BaseModel):
    question: str
    answer: str
    sources: list[Source]
    mode: Literal["gemini", "search"]
    commit: str


class Conversation(BaseModel):
    id: str
    title: str
    updated: str


class Chat(Conversation):
    turns: list[Turn]
