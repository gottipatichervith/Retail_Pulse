import sqlite3

from src import ingestion_pipeline, pipeline_audit


class SilentLogger:
    def info(self, *args, **kwargs):
        pass

    def warning(self, *args, **kwargs):
        pass

    def error(self, *args, **kwargs):
        pass

    def exception(self, *args, **kwargs):
        pass


def test_pipeline_failure_is_recorded_when_sales_database_is_unavailable(
    tmp_path, monkeypatch
):
    audit_file = tmp_path / "retailpulse_audit.db"
    monkeypatch.setattr(pipeline_audit, "AUDIT_DATABASE_FILE", audit_file)
    monkeypatch.setattr(
        ingestion_pipeline,
        "DATABASE_FILE",
        tmp_path / "missing-sales-database.db",
    )
    monkeypatch.setattr(ingestion_pipeline, "logger", SilentLogger())

    result = ingestion_pipeline.process_file_in_batches(
        tmp_path / "incoming.csv"
    )

    assert result["status"] == "FAILED"
    assert "Database not found" in result["error"]

    with sqlite3.connect(audit_file) as connection:
        run = connection.execute(
            """
            SELECT status, error_message
            FROM pipeline_file_audit
            """
        ).fetchone()

    assert run[0] == "FAILED"
    assert "Database not found" in run[1]


def test_pipeline_audit_database_uses_the_existing_audit_schema(tmp_path, monkeypatch):
    audit_file = tmp_path / "retailpulse_audit.db"
    monkeypatch.setattr(pipeline_audit, "AUDIT_DATABASE_FILE", audit_file)

    connection = pipeline_audit.connect_audit_database()
    try:
        tables = {
            row["name"]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }
    finally:
        connection.close()

    assert {"pipeline_file_audit", "pipeline_batch_audit"} <= tables
