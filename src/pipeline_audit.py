import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
AUDIT_DATABASE_FILE = BASE_DIR / "database" / "retailpulse_audit.db"
AUDIT_SCHEMA_FILE = BASE_DIR / "sql" / "pipeline_audit_schema.sql"


def connect_audit_database(read_only=False) -> sqlite3.Connection:
    if read_only:
        if not AUDIT_DATABASE_FILE.exists():
            raise FileNotFoundError(
                f"Pipeline audit database not found: {AUDIT_DATABASE_FILE}"
            )
        connection = sqlite3.connect(
            f"{AUDIT_DATABASE_FILE.as_uri()}?mode=ro",
            uri=True,
        )
        connection.row_factory = sqlite3.Row
        return connection

    AUDIT_DATABASE_FILE.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(AUDIT_DATABASE_FILE)
    connection.row_factory = sqlite3.Row
    connection.executescript(AUDIT_SCHEMA_FILE.read_text(encoding="utf-8"))
    return connection
