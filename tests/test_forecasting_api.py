import csv
import sqlite3

from src import api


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
            CREATE TABLE inventory (
                product_id TEXT,
                store_id TEXT,
                current_stock INTEGER,
                reorder_level INTEGER,
                lead_time_days INTEGER
            );
            INSERT INTO inventory VALUES ('P001', 'ST01', 0, 5, 3);
            """
        )


def write_csv(path, columns, rows):
    with path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


def test_forecasting_returns_filtered_metrics_and_recommendations(
    tmp_path, monkeypatch
):
    database = tmp_path / "retailpulse.db"
    forecast_file = tmp_path / "demand_forecasts.csv"
    metrics_file = tmp_path / "forecast_metrics.csv"
    create_database(database)
    forecast_rows = [
        {
            "sales_date": "2026-02-04",
            "product_id": "P001",
            "store_id": "ST01",
            "actual_quantity": 1,
            "model": model,
            "predicted_quantity": prediction,
        }
        for model, prediction in [
            ("moving_average", 0.5),
            ("naive", 0),
        ]
    ]
    write_csv(
        forecast_file,
        ["sales_date", "product_id", "store_id", "actual_quantity", "model", "predicted_quantity"],
        forecast_rows,
    )
    write_csv(
        metrics_file,
        ["model", "MAE", "RMSE", "MAPE_percent", "test_records", "zero_actual_records"],
        [
            {"model": "moving_average", "MAE": 0.5, "RMSE": 0.5, "MAPE_percent": 50, "test_records": 1, "zero_actual_records": 0},
            {"model": "naive", "MAE": 1, "RMSE": 1, "MAPE_percent": 100, "test_records": 1, "zero_actual_records": 0},
        ],
    )
    monkeypatch.setattr(api, "DATABASE_FILE", database)
    monkeypatch.setattr(api, "FORECAST_FILE", forecast_file)
    monkeypatch.setattr(api, "FORECAST_METRICS_FILE", metrics_file)

    result = api.forecasting(product_id="P001", store_id="ST01")

    assert result["selectedModel"] == "moving_average"
    assert result["validationDays"] == 1
    assert result["future30DayAvailable"] is False
    assert result["history"] == [
        {"date": "2026-02-04", "actual": 1.0, "predicted": 0.5}
    ]
    assert result["inventoryRecommendations"][0]["recommended_order_quantity"] > 0
    assert result["inventoryRecommendations"][0]["stockout_risk"] == "CRITICAL"
