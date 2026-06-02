from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
            env_file=".env",
            extra="ignore"
    )

    # intervals.icu
    intervals_base_url: str = "https://intervals.icu/api/v1"
    intervals_api_key: str
    intervals_athlete_id: str

    # Claude API
    claude_api_key: str
    claude_model: str

    # App
    secret_key: str
    frontend_url: str
    cors_origins: str

    @field_validator("claude_model")
    @classmethod
    def normalize_claude_model(cls, value: str) -> str:
        legacy_names = {
            "sonnet-4": "claude-sonnet-4-20250514",
            "claude-sonnet-4": "claude-sonnet-4-20250514",
        }
        return legacy_names.get(value, value)


settings = Settings()
