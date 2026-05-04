from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    app_title: str = "LearnPath Studio API"
    app_version: str = "0.1.0"

    database_url: str = "postgresql+asyncpg://postgres:postgres@db:5432/learnpath"

    cors_allowed_origins: str = "http://localhost:5173,http://localhost:3000"

    cloudflare_account_id: str = ""
    cloudflare_stream_api_token: str = ""
    cloudflare_stream_customer_subdomain: str = ""

    ai_service_url: str = "http://host.docker.internal:2773"
    ai_service_timeout_seconds: int = 300

    log_level: str = "INFO"

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


@lru_cache
def get_settings() -> Settings:
    return Settings()
