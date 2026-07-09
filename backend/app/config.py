from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Database
    database_url: str

    # Auth
    secret_key: str
    access_token_expire_minutes: int = 60
    algorithm: str = "HS256"
    cookie_secure: bool = False

    # CORS — comma-separated list of allowed frontend origins.
    cors_origins: str = "http://localhost:3000"

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    # Background pipeline — how often the scheduled job scan runs, in hours.
    # (In-process scheduler; runs in every app instance — keep to one instance.)
    scan_interval_hours: float = 2.0

    # Google OAuth ("Continue with Google"). The client id is the OAuth 2.0
    # Web client id from Google Cloud Console; empty disables the feature.
    google_client_id: str = ""

    # AI — set at least one key; providers are tried in order: Groq → Gemini → OpenAI
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    # Uploads
    max_upload_mb: int = 5

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    # AI
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"


settings = Settings()