from pathlib import Path

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")
    data_dir: Path = ROOT / "data"
    gemini_api_key: SecretStr = SecretStr("")
    github_token: SecretStr = SecretStr("")
    gemini_model: str = "gemini-2.5-flash"
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    max_files: int = Field(500, ge=1, le=2000)
    max_file_bytes: int = Field(160_000, ge=256, le=1_000_000)
    max_repo_bytes: int = Field(4_000_000, ge=1024, le=20_000_000)
    chunk_size: int = Field(850, ge=120, le=2000)
    chunk_overlap: int = Field(120, ge=0)
    timeout_seconds: int = Field(30, ge=1, le=180)
    context_chars: int = Field(7000, ge=2000, le=20000)
    origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080"
    )

    @model_validator(mode="after")
    def validate_overlap(self):
        if self.chunk_overlap > self.chunk_size // 2:
            raise ValueError("Chunk overlap must be at most half the chunk size")
        return self


class Problem(Exception):
    def __init__(self, status: int, detail: str):
        self.status, self.detail = status, detail
        super().__init__(detail)
