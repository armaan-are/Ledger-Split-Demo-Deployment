import os
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite:///./ledgersplit.db"
    secret_key: str = "dev-only-change-this-before-deployment"
    frontend_origin: str = "http://localhost:5173"
    cookie_secure: bool = False
    cookie_samesite: str = "lax"
    token_expire_minutes: int = 60
    # Classroom demo only: any email/password logs in, creating the account if needed.
    demo_login: bool = False
    # Serve frontend/dist from the API process (single-host deploys like Heroku).
    serve_frontend: bool = False
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


@lru_cache

def get_settings() -> Settings:
    return Settings()
