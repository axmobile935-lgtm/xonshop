from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_NAME: str = "TechStore Mini App"
    DEBUG: bool = False
    SECRET_KEY: str = "change-me"
    CORS_ORIGINS: list[str] = ["http://localhost:5173"]

    # PostgreSQL
    POSTGRES_USER: str = "shop"
    POSTGRES_PASSWORD: str = "shop"
    POSTGRES_HOST: str = "localhost"
    POSTGRES_PORT: int = 5432
    POSTGRES_DB: str = "shop"
    DATABASE_URL: str | None = None  # to'liq URL berilsa, shu ishlatiladi

    # Telegram
    BOT_TOKEN: str = ""
    WEBAPP_URL: str = ""
    WEBHOOK_PATH: str = "/webhook"

    # Adminlar: Telegram ID lar vergul bilan, masalan 6342327248,123456
    ADMIN_IDS: str = ""

    # To'lov (kartaga o'tkazma)
    PAYMENT_CARD: str = ""
    PAYMENT_CARD_OWNER: str = ""



    @property
    def admin_ids(self) -> list[int]:
        return [int(x) for x in self.ADMIN_IDS.replace(" ", "").split(",") if x.isdigit()]

    @property
    def db_url(self) -> str:
        if self.DATABASE_URL:
            return self.DATABASE_URL
        return (
            f"postgresql+asyncpg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
