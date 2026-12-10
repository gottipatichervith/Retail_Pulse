import sqlite3
from datetime import date

from src import api


def create_database(path, purchases):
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
            CREATE VIEW v_bi_customer_cohort_retention AS
            SELECT
                '2026-01' AS cohort_month,
                '2026-01' AS activity_month,
                0 AS month_number,
                1 AS cohort_size,
                1 AS active_customers,
                100.0 AS retention_rate_pct;
            """
        )
        for order in purchases:
            connection.execute(
                """
                INSERT INTO orders
                VALUES (?, ?, ?, 'ST01', 'Completed')
                """,
                (order["order_id"], order["date"], order["customer"]),
            )
            connection.execute(
                """
                INSERT INTO order_items
                VALUES (?, 'P001', ?, ?, 0, ?, ?)
                """,
                (
                    order["order_id"],
                    order["quantity"],
                    order["amount"] / order["quantity"],
                    order["amount"],
                    order["amount"],
                ),
            )


def test_customer_insights_returns_filtered_metrics_and_existing_segments(
    tmp_path, monkeypatch
):
    database = tmp_path / "retailpulse.db"
    create_database(
        database,
        [
            {"order_id": "O1", "date": "2026-01-10", "customer": "C1", "quantity": 2, "amount": 700},
            {"order_id": "O2", "date": "2026-01-15", "customer": "C2", "quantity": 1, "amount": 100},
            {"order_id": "O3", "date": "2026-02-01", "customer": "C2", "quantity": 1, "amount": 100},
        ],
    )
    monkeypatch.setattr(api, "DATABASE_FILE", database)

    result = api.customer_insights(
        start_date=date(2026, 1, 1),
        end_date=date(2026, 2, 1),
        segment=None,
    )

    assert result["summary"]["totalCustomers"] == 2
    assert result["summary"]["repeatCustomers"] == 1
    assert result["summary"]["oneTimeCustomers"] == 1
    assert result["summary"]["averageOrderValue"] == 300
    assert result["decliningActivitySupported"] is True
    assert {row["customer_segment"] for row in result["customers"]} == {
        "High Value",
        "Recent Low Engagement",
    }
    assert result["cohorts"][0]["retention_rate_pct"] == 100


def test_customer_insights_reports_when_repeat_history_is_insufficient(
    tmp_path, monkeypatch
):
    database = tmp_path / "retailpulse.db"
    create_database(
        database,
        [
            {"order_id": "O1", "date": "2026-01-10", "customer": "C1", "quantity": 1, "amount": 100},
        ],
    )
    monkeypatch.setattr(api, "DATABASE_FILE", database)

    result = api.customer_insights(
        start_date=None,
        end_date=None,
        segment=None,
    )

    assert result["summary"]["repeatCustomers"] == 0
    assert result["decliningActivitySupported"] is False
    assert result["decliningCustomers"] == []
