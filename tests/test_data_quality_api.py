import csv
import sqlite3

from src import api, pipeline_audit


def create_database(path):
    with sqlite3.connect(path) as connection:
        connection.executescript(
            """
            CREATE TABLE orders (
                order_id TEXT,
                order_date TEXT,
                customer_id TEXT,
                store_id TEXT,
                status TEXT
            );
            CREATE TABLE order_items (
                order_id TEXT,
                product_id TEXT,
                quantity INTEGER,
                unit_price REAL,
                discount REAL,
                gross_amount REAL,
                net_amount REAL
            );
            INSERT INTO orders VALUES ('O1', '2026-01-10', 'C1', 'ST01', 'Completed');
            INSERT INTO order_items VALUES ('O1', 'P001', 2, 50, 0, 100, 100);
            """
        )


def test_data_quality_uses_source_database_and_legacy_run_data(
    tmp_path, monkeypatch
):
    database = tmp_path / "retailpulse.db"
    create_database(database)
    source_file = tmp_path / "cleaned_sales.csv"
    rejected_file = tmp_path / "rejected_records.csv"
    log_file = tmp_path / "pipeline_log.csv"
    audit_file = tmp_path / "retailpulse_audit.db"

    source = {
        "order_id": "O1",
        "order_date": "2026-01-10",
        "customer_id": "C1",
        "store_id": "ST01",
        "product_id": "P001",
        "quantity": "2",
        "unit_price": "50",
        "discount": "0",
        "gross_amount": "100",
        "net_amount": "100",
    }
    with source_file.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=source.keys())
        writer.writeheader()
        writer.writerow(source)
        writer.writerow(source)
    with rejected_file.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=["order_id", "rejection_reason"])
        writer.writeheader()
        writer.writerow({"order_id": "O2", "rejection_reason": "Missing quantity"})
    with log_file.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(
            file,
            fieldnames=[
                "filename", "start_time", "end_time", "records_read",
                "inserted", "updated", "rejected", "skipped", "status",
                "error_message",
            ],
        )
        writer.writeheader()
        writer.writerow({
            "filename": "sales.csv",
            "start_time": "2026-01-11T10:00:00",
            "end_time": "2026-01-11T10:00:03",
            "records_read": 2,
            "inserted": 1,
            "updated": 0,
            "rejected": 1,
            "skipped": 0,
            "status": "SUCCESS",
            "error_message": "",
        })

    monkeypatch.setattr(api, "DATABASE_FILE", database)
    monkeypatch.setattr(api, "CLEANED_SALES_FILE", source_file)
    monkeypatch.setattr(api, "REJECTED_RECORDS_FILE", rejected_file)
    monkeypatch.setattr(api, "PIPELINE_LOG_FILE", log_file)
    monkeypatch.setattr(pipeline_audit, "AUDIT_DATABASE_FILE", audit_file)

    result = api.data_quality()

    assert result["summary"]["totalProcessed"] == 2
    assert result["summary"]["successfullyLoaded"] == 1
    assert result["summary"]["rejectedRecords"] == 1
    assert result["summary"]["duplicateSourceRows"] == 1
    assert result["reconciliation"]["status"] == "MATCH"
    assert result["exceptions"][0]["rejection_reason"] == "Missing quantity"

    detail = api.pipeline_run_detail("legacy-1")
    assert detail["filename"] == "sales.csv"
    assert detail["duration_seconds"] == 3
    assert detail["batches"] == []
