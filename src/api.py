import csv
import math
import sqlite3
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from src.inventory_decisions import calculate_inventory_recommendation
from src.pipeline_audit import connect_audit_database

BASE_DIR = Path(__file__).resolve().parent.parent
DATABASE_FILE = BASE_DIR / "database" / "retailpulse.db"
FORECAST_FILE = BASE_DIR / "data" / "processed" / "demand_forecasts.csv"
FORECAST_METRICS_FILE = BASE_DIR / "data" / "processed" / "forecast_metrics.csv"
PIPELINE_LOG_FILE = BASE_DIR / "logs" / "pipeline_log.csv"
REJECTED_RECORDS_FILE = BASE_DIR / "data" / "processed" / "rejected_records.csv"
CLEANED_SALES_FILE = BASE_DIR / "data" / "processed" / "cleaned_sales.csv"

app = FastAPI(title="RetailPulse API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["GET"],
    allow_headers=["*"],
)


def connect_database() -> sqlite3.Connection:
    if not DATABASE_FILE.exists():
        raise HTTPException(status_code=500, detail="RetailPulse database was not found")

    connection = sqlite3.connect(DATABASE_FILE)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute(
        """
        CREATE VIEW IF NOT EXISTS v_retail_sales AS
        WITH ranked_items AS (
            SELECT
                oi.order_id,
                oi.product_id,
                oi.quantity,
                oi.unit_price,
                oi.discount,
                oi.gross_amount,
                oi.net_amount,
                ROW_NUMBER() OVER (
                    PARTITION BY
                        oi.order_id,
                        oi.product_id,
                        oi.quantity,
                        oi.unit_price,
                        oi.discount,
                        oi.gross_amount,
                        oi.net_amount
                    ORDER BY oi.rowid
                ) AS row_num
            FROM order_items oi
        )
        SELECT
            o.order_id,
            o.order_date,
            o.customer_id,
            o.store_id,
            ri.product_id,
            ri.quantity,
            ri.unit_price,
            ri.discount,
            ri.gross_amount,
            ri.net_amount
        FROM orders o
        JOIN ranked_items ri ON ri.order_id = o.order_id
        WHERE o.status = 'Completed'
          AND o.order_id <> 'ORD9999'
          AND ri.row_num = 1
        """
    )
    connection.commit()
    return connection


def date_filter(alias: str, start_date: Optional[date], end_date: Optional[date]) -> tuple[str, list]:
    clauses = []
    params = []
    if start_date:
        clauses.append(f"{alias}.order_date >= ?")
        params.append(start_date.isoformat())
    if end_date:
        clauses.append(f"{alias}.order_date <= ?")
        params.append(end_date.isoformat())
    return (" AND ".join(clauses), params)


@app.get("/api/health")
def health():
    with connect_database() as connection:
        connection.execute("SELECT 1").fetchone()
    return {"status": "ok", "database": "connected"}


@app.get("/api/filters")
def filters():
    with connect_database() as connection:
        products = [row["product_id"] for row in connection.execute(
            "SELECT product_id FROM products ORDER BY product_id"
        )]
        stores = [row["store_id"] for row in connection.execute(
            "SELECT store_id FROM stores ORDER BY store_id"
        )]
        limits = connection.execute(
            "SELECT MIN(order_date) AS min_date, MAX(order_date) AS max_date FROM orders"
        ).fetchone()
    return {
        "products": products,
        "stores": stores,
        "minDate": limits["min_date"],
        "maxDate": limits["max_date"],
    }


@app.get("/api/customer-insights")
def customer_insights(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    segment: Optional[str] = Query(default=None),
):
    clause, params = date_filter("b", start_date, end_date)
    where = f"WHERE {clause}" if clause else ""
    allowed_segments = {
        "High Value",
        "At Risk",
        "Recent Low Engagement",
        "Low Engagement",
    }
    if segment and segment not in allowed_segments:
        raise HTTPException(status_code=400, detail="Invalid customer segment")

    with connect_database() as connection:
        customer_rows = [
            dict(row)
            for row in connection.execute(
                f"""
                WITH customer_metrics AS (
                    SELECT
                        b.customer_id,
                        COUNT(DISTINCT b.order_id) AS total_orders,
                        SUM(b.quantity) AS units_purchased,
                        ROUND(SUM(b.net_amount), 2) AS net_spending,
                        MIN(b.order_date) AS first_purchase_date,
                        MAX(b.order_date) AS most_recent_purchase_date,
                        ROUND(
                            SUM(b.net_amount) * 1.0
                            / NULLIF(COUNT(DISTINCT b.order_id), 0),
                            2
                        ) AS average_order_value,
                        CAST(
                            julianday(
                                COALESCE(
                                    ?,
                                    (SELECT MAX(order_date) FROM v_retail_sales)
                                )
                            ) - julianday(MAX(b.order_date))
                            AS INTEGER
                        ) AS recency_days
                    FROM v_retail_sales b
                    {where}
                    GROUP BY b.customer_id
                )
                SELECT
                    *,
                    CASE
                        WHEN net_spending >= 625 AND recency_days <= 29
                            THEN 'High Value'
                        WHEN net_spending >= 625 AND recency_days > 29
                            THEN 'At Risk'
                        WHEN net_spending < 625 AND recency_days <= 29
                            THEN 'Recent Low Engagement'
                        ELSE 'Low Engagement'
                    END AS customer_segment
                FROM customer_metrics
                ORDER BY net_spending DESC, customer_id
                """,
                [end_date.isoformat() if end_date else None, *params],
            )
        ]

        cohort_clause = []
        cohort_params = []
        if start_date:
            cohort_clause.append("cohort_month >= ?")
            cohort_params.append(start_date.strftime("%Y-%m"))
        if end_date:
            cohort_clause.append("activity_month <= ?")
            cohort_params.append(end_date.strftime("%Y-%m"))
        cohort_where = (
            f"WHERE {' AND '.join(cohort_clause)}" if cohort_clause else ""
        )
        cohorts = [
            dict(row)
            for row in connection.execute(
                f"""
                SELECT
                    cohort_month,
                    activity_month,
                    month_number,
                    cohort_size,
                    active_customers,
                    retention_rate_pct
                FROM v_bi_customer_cohort_retention
                {cohort_where}
                ORDER BY cohort_month, month_number
                """,
                cohort_params,
            )
        ]

        activity_rows = [
            dict(row)
            for row in connection.execute(
                f"""
                SELECT
                    b.customer_id,
                    COUNT(DISTINCT CASE
                        WHEN b.order_date > date(
                            COALESCE(
                                ?,
                                (SELECT MAX(order_date) FROM v_retail_sales)
                            ),
                            '-30 days'
                        )
                        THEN b.order_id
                    END) AS recent_orders,
                    COUNT(DISTINCT CASE
                        WHEN b.order_date <= date(
                            COALESCE(
                                ?,
                                (SELECT MAX(order_date) FROM v_retail_sales)
                            ),
                            '-30 days'
                        )
                        AND b.order_date > date(
                            COALESCE(
                                ?,
                                (SELECT MAX(order_date) FROM v_retail_sales)
                            ),
                            '-60 days'
                        )
                        THEN b.order_id
                    END) AS previous_orders
                FROM v_retail_sales b
                {where}
                GROUP BY b.customer_id
                """,
                [
                    end_date.isoformat() if end_date else None,
                    end_date.isoformat() if end_date else None,
                    end_date.isoformat() if end_date else None,
                    *params,
                ],
            )
        ]

    activity_by_customer = {row["customer_id"]: row for row in activity_rows}
    repeat_history_exists = any(row["total_orders"] > 1 for row in customer_rows)
    declining = []
    if repeat_history_exists:
        for row in customer_rows:
            activity = activity_by_customer.get(row["customer_id"], {})
            if (
                row["total_orders"] > 1
                and activity.get("previous_orders", 0) > activity.get("recent_orders", 0)
            ):
                declining.append({
                    **row,
                    "recent_orders": activity["recent_orders"],
                    "previous_orders": activity["previous_orders"],
                })

    visible_customers = [
        row for row in customer_rows
        if not segment or row["customer_segment"] == segment
    ]
    total = len(visible_customers)
    repeat = sum(row["total_orders"] > 1 for row in visible_customers)

    return {
        "summary": {
            "totalCustomers": total,
            "repeatCustomers": repeat,
            "oneTimeCustomers": sum(row["total_orders"] == 1 for row in visible_customers),
            "averageOrderValue": round(
                sum(row["net_spending"] for row in visible_customers)
                / sum(row["total_orders"] for row in visible_customers),
                2,
            ) if visible_customers else 0,
            "historicalCustomerValue": round(
                sum(row["net_spending"] for row in visible_customers),
                2,
            ),
        },
        "segments": [
            {
                "segment": name,
                "customers": sum(
                    row["customer_segment"] == name for row in visible_customers
                ),
            }
            for name in sorted(allowed_segments)
        ],
        "customers": visible_customers,
        "topCustomers": visible_customers[:10],
        "cohorts": cohorts,
        "decliningCustomers": declining,
        "decliningActivitySupported": repeat_history_exists,
    }


@app.get("/api/dashboard")
def dashboard(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
):
    clause, params = date_filter("b", start_date, end_date)
    where = f"WHERE {clause}" if clause else ""

    with connect_database() as connection:
        kpis = connection.execute(
            f"""
            SELECT
                ROUND(COALESCE(SUM(b.net_amount), 0), 2) AS net_sales,
                COUNT(DISTINCT b.order_id) AS total_orders,
                COUNT(DISTINCT b.customer_id) AS customers,
                ROUND(
                    COALESCE(SUM(b.net_amount), 0)
                    / NULLIF(COUNT(DISTINCT b.order_id), 0),
                    2
                ) AS average_order_value
            FROM v_retail_sales b
            {where}
            """,
            params,
        ).fetchone()

        trend = [
            dict(row)
            for row in connection.execute(
                f"""
                SELECT
                    b.order_date AS date,
                    ROUND(SUM(b.net_amount), 2) AS net_sales,
                    COUNT(DISTINCT b.order_id) AS orders
                FROM v_retail_sales b
                {where}
                GROUP BY b.order_date
                ORDER BY b.order_date
                """,
                params,
            )
        ]

        top_products = [
            dict(row)
            for row in connection.execute(
                f"""
                SELECT
                    b.product_id AS product_id,
                    ROUND(SUM(b.net_amount), 2) AS net_sales,
                    SUM(b.quantity) AS units
                FROM v_retail_sales b
                {where}
                GROUP BY b.product_id
                ORDER BY net_sales DESC
                LIMIT 5
                """,
                params,
            )
        ]

        store_performance = [
            dict(row)
            for row in connection.execute(
                f"""
                SELECT
                    b.store_id AS store_id,
                    ROUND(SUM(b.net_amount), 2) AS net_sales,
                    COUNT(DISTINCT b.order_id) AS orders,
                    SUM(b.quantity) AS units
                FROM v_retail_sales b
                {where}
                GROUP BY b.store_id
                ORDER BY net_sales DESC
                """,
                params,
            )
        ]

    return {
        "kpis": dict(kpis),
        "trend": trend,
        "topProducts": top_products,
        "storePerformance": store_performance,
    }


@app.get("/api/sales")
def sales(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    product_id: Optional[str] = Query(default=None),
    store_id: Optional[str] = Query(default=None),
):
    clauses = []
    params = []
    clause, date_params = date_filter("b", start_date, end_date)
    if clause:
        clauses.append(clause)
        params.extend(date_params)
    if product_id:
        clauses.append("b.product_id = ?")
        params.append(product_id)
    if store_id:
        clauses.append("b.store_id = ?")
        params.append(store_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with connect_database() as connection:
        monthly = [
            dict(row)
            for row in connection.execute(
                f"""
                WITH monthly AS (
                    SELECT
                        strftime('%Y-%m', b.order_date) AS month,
                        ROUND(SUM(b.net_amount), 2) AS net_sales,
                        COUNT(DISTINCT b.order_id) AS orders,
                        SUM(b.quantity) AS units
                    FROM v_retail_sales b
                    {where}
                    GROUP BY strftime('%Y-%m', b.order_date)
                )
                SELECT
                    month,
                    net_sales,
                    orders,
                    units,
                    ROUND(
                        CASE
                            WHEN LAG(net_sales) OVER (ORDER BY month) IS NULL
                                 OR LAG(net_sales) OVER (ORDER BY month) = 0
                            THEN 0
                            ELSE (
                                net_sales - LAG(net_sales) OVER (ORDER BY month)
                            ) * 100.0 / LAG(net_sales) OVER (ORDER BY month)
                        END,
                        2
                    ) AS growth_percentage
                FROM monthly
                ORDER BY month
                """,
                params,
            )
        ]

        products = [
            dict(row)
            for row in connection.execute(
                f"""
                SELECT
                    b.product_id AS product_id,
                    ROUND(SUM(b.net_amount), 2) AS net_sales,
                    SUM(b.quantity) AS units,
                    ROUND(
                        SUM(b.net_amount) * 100.0
                        / NULLIF(SUM(SUM(b.net_amount)) OVER (), 0),
                        2
                    ) AS contribution_percentage
                FROM v_retail_sales b
                {where}
                GROUP BY b.product_id
                ORDER BY net_sales DESC
                """,
                params,
            )
        ]

        stores = [
            dict(row)
            for row in connection.execute(
                f"""
                SELECT
                    b.store_id AS store_id,
                    ROUND(SUM(b.net_amount), 2) AS net_sales,
                    COUNT(DISTINCT b.order_id) AS orders,
                    ROUND(
                        SUM(b.net_amount)
                        / NULLIF(COUNT(DISTINCT b.order_id), 0),
                        2
                    ) AS average_order_value
                FROM v_retail_sales b
                {where}
                GROUP BY b.store_id
                ORDER BY net_sales DESC
                """,
                params,
            )
        ]

    return {"monthly": monthly, "products": products, "stores": stores}


@app.get("/api/inventory")
def inventory(
    product_id: Optional[str] = Query(default=None),
    store_id: Optional[str] = Query(default=None),
):
    clauses = []
    params = []
    if product_id:
        clauses.append("i.product_id = ?")
        params.append(product_id)
    if store_id:
        clauses.append("i.store_id = ?")
        params.append(store_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with connect_database() as connection:
        rows = [
            dict(row)
            for row in connection.execute(
                f"""
                WITH sales_summary AS (
                    SELECT
                        b.store_id,
                        b.product_id,
                        SUM(b.quantity) AS units_sold,
                        COUNT(DISTINCT b.order_date) AS selling_days
                    FROM v_retail_sales b
                    GROUP BY b.store_id, b.product_id
                )
                SELECT
                    i.product_id,
                    i.store_id,
                    i.current_stock,
                    i.reorder_level,
                    i.lead_time_days,
                    COALESCE(s.units_sold, 0) AS units_sold,
                    ROUND(
                        COALESCE(s.units_sold, 0) * 1.0
                        / NULLIF(s.selling_days, 0),
                        2
                    ) AS average_daily_demand
                FROM inventory i
                LEFT JOIN sales_summary s
                    ON s.store_id = i.store_id
                    AND s.product_id = i.product_id
                {where}
                ORDER BY i.store_id, i.product_id
                """,
                params,
            )
        ]

    items = []
    for row in rows:
        demand = float(row["average_daily_demand"] or 0)
        stock = int(row["current_stock"])
        reorder_level = int(row["reorder_level"])
        lead_time = int(row["lead_time_days"])
        days_remaining = round(stock / demand, 1) if demand > 0 else None

        if stock == 0:
            status = "OUT_OF_STOCK"
        elif demand > 0 and days_remaining is not None and days_remaining < lead_time:
            status = "HIGH_RISK"
        elif stock < reorder_level:
            status = "REORDER"
        else:
            status = "SUFFICIENT"

        lead_time_demand = max(0, round(demand * lead_time))
        reorder_quantity = max(0, lead_time_demand + max(0, round(demand)) - stock)

        items.append({
            **row,
            "daysOfStockRemaining": days_remaining,
            "status": status,
            "reorderQuantity": reorder_quantity,
        })

    low_stock = sum(1 for item in items if item["status"] in {"REORDER", "HIGH_RISK"})
    out_of_stock = sum(1 for item in items if item["status"] == "OUT_OF_STOCK")

    return {
        "summary": {
            "totalProducts": len(items),
            "lowStockItems": low_stock,
            "outOfStockItems": out_of_stock,
        },
        "items": items,
    }


@app.get("/api/forecasting")
def forecasting(
    product_id: Optional[str] = Query(default=None),
    store_id: Optional[str] = Query(default=None),
):
    if not FORECAST_FILE.exists() or not FORECAST_METRICS_FILE.exists():
        raise HTTPException(
            status_code=503,
            detail="Forecast data is not available. Generate forecasting outputs first.",
        )

    with FORECAST_FILE.open(newline="", encoding="utf-8") as file:
        forecast_rows = [
            row for row in csv.DictReader(file)
            if (not product_id or row["product_id"] == product_id)
            and (not store_id or row["store_id"] == store_id)
        ]
    with FORECAST_METRICS_FILE.open(newline="", encoding="utf-8") as file:
        metrics_rows = list(csv.DictReader(file))

    if not forecast_rows:
        return {
            "validationDays": 0,
            "future30DayAvailable": False,
            "selectedModel": None,
            "metrics": [],
            "history": [],
            "productForecasts": [],
            "inventoryRecommendations": [],
        }

    metrics = []
    for metric in metrics_rows:
        model_rows = [row for row in forecast_rows if row["model"] == metric["model"]]
        if not model_rows:
            continue
        errors = [
            float(row["actual_quantity"]) - float(row["predicted_quantity"])
            for row in model_rows
        ]
        absolute_errors = [abs(error) for error in errors]
        nonzero_actual_errors = [
            abs(
                (float(row["actual_quantity"]) - float(row["predicted_quantity"]))
                / float(row["actual_quantity"])
            )
            for row in model_rows
            if float(row["actual_quantity"]) != 0
        ]
        metrics.append({
            "model": metric["model"],
            "MAE": round(sum(absolute_errors) / len(absolute_errors), 4),
            "RMSE": round(math.sqrt(sum(error * error for error in errors) / len(errors)), 4),
            "MAPE_percent": round(
                sum(nonzero_actual_errors) * 100 / len(nonzero_actual_errors), 2
            ) if nonzero_actual_errors else None,
            "test_records": len(model_rows),
            "zero_actual_records": sum(
                float(row["actual_quantity"]) == 0 for row in model_rows
            ),
        })

    if not metrics:
        raise HTTPException(
            status_code=500,
            detail="Forecast metrics do not match the saved forecast records.",
        )

    best_model = min(metrics, key=lambda row: row["MAE"])["model"]
    selected_rows = [row for row in forecast_rows if row["model"] == best_model]
    history_by_date = defaultdict(lambda: {"actual": 0.0, "predicted": 0.0})
    demand_by_pair = defaultdict(list)
    for row in selected_rows:
        actual = float(row["actual_quantity"])
        predicted = float(row["predicted_quantity"])
        history_by_date[row["sales_date"]]["actual"] += actual
        history_by_date[row["sales_date"]]["predicted"] += predicted
        demand_by_pair[(row["product_id"], row["store_id"])].append(predicted)

    with connect_database() as connection:
        clauses = []
        params = []
        if product_id:
            clauses.append("product_id = ?")
            params.append(product_id)
        if store_id:
            clauses.append("store_id = ?")
            params.append(store_id)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        inventory_rows = [
            dict(row)
            for row in connection.execute(
                f"""
                SELECT product_id, store_id, current_stock, reorder_level, lead_time_days
                FROM inventory
                {where}
                ORDER BY store_id, product_id
                """,
                params,
            )
        ]

    recommendations = []
    for item in inventory_rows:
        forecasts = demand_by_pair.get((item["product_id"], item["store_id"]))
        if not forecasts:
            continue
        daily_demand = sum(forecasts) / len(forecasts)
        recommendations.append({
            **item,
            **calculate_inventory_recommendation(
                daily_demand=daily_demand,
                current_stock=item["current_stock"],
                reorder_level=item["reorder_level"],
                lead_time=item["lead_time_days"],
            ),
        })

    return {
        "validationDays": len(history_by_date),
        "future30DayAvailable": False,
        "selectedModel": best_model,
        "metrics": sorted(metrics, key=lambda row: row["MAE"]),
        "history": [
            {
                "date": day,
                "actual": round(values["actual"], 2),
                "predicted": round(values["predicted"], 2),
            }
            for day, values in sorted(history_by_date.items())
        ],
        "productForecasts": [
            {
                "date": row["sales_date"],
                "product_id": row["product_id"],
                "store_id": row["store_id"],
                "actual": float(row["actual_quantity"]),
                "predicted": float(row["predicted_quantity"]),
            }
            for row in selected_rows
        ],
        "inventoryRecommendations": recommendations,
    }


def _duration_seconds(started_at, completed_at):
    if not started_at or not completed_at:
        return None
    try:
        started = datetime.fromisoformat(started_at)
        completed = datetime.fromisoformat(completed_at)
    except ValueError:
        return None
    return max(0, round((completed - started).total_seconds(), 2))


def _pipeline_runs():
    try:
        audit_connection = connect_audit_database(read_only=True)
    except FileNotFoundError:
        runs = []
    else:
        try:
            runs = [
                dict(row)
                for row in audit_connection.execute(
                    """
                    SELECT
                        run_id, filename, started_at, completed_at, status,
                        total_records, valid_records, rejected_records,
                        inserted_records, updated_records, skipped_records,
                        error_message
                    FROM pipeline_file_audit
                    ORDER BY started_at DESC
                    """
                )
            ]
        finally:
            audit_connection.close()

    for run in runs:
        run["duration_seconds"] = _duration_seconds(
            run["started_at"], run["completed_at"]
        )
        run["source"] = "audit"

    if PIPELINE_LOG_FILE.exists():
        with PIPELINE_LOG_FILE.open(newline="", encoding="utf-8") as file:
            for index, row in enumerate(csv.DictReader(file), start=1):
                runs.append({
                    "run_id": f"legacy-{index}",
                    "filename": row.get("filename", ""),
                    "started_at": row.get("start_time", ""),
                    "completed_at": row.get("end_time", ""),
                    "status": row.get("status", "UNKNOWN"),
                    "total_records": int(row.get("records_read") or 0),
                    "valid_records": max(
                        0,
                        int(row.get("records_read") or 0)
                        - int(row.get("rejected") or 0),
                    ),
                    "rejected_records": int(row.get("rejected") or 0),
                    "inserted_records": int(row.get("inserted") or 0),
                    "updated_records": int(row.get("updated") or 0),
                    "skipped_records": int(row.get("skipped") or 0),
                    "error_message": row.get("error_message") or None,
                    "duration_seconds": _duration_seconds(
                        row.get("start_time"), row.get("end_time")
                    ),
                    "source": "legacy log",
                })

    return sorted(
        runs,
        key=lambda run: run.get("started_at") or "",
        reverse=True,
    )


@app.get("/api/data-quality")
def data_quality():
    runs = _pipeline_runs()
    rejected = []
    if REJECTED_RECORDS_FILE.exists():
        with REJECTED_RECORDS_FILE.open(newline="", encoding="utf-8") as file:
            rejected = list(csv.DictReader(file))

    anomalies = []
    with connect_database() as connection:
        invalid_rows = [
            dict(row)
            for row in connection.execute(
                """
                SELECT
                    order_id, product_id, quantity, unit_price,
                    discount, gross_amount, net_amount
                FROM order_items
                WHERE quantity <= 0
                   OR unit_price < 0
                   OR discount < 0
                   OR discount > gross_amount
                   OR net_amount < 0
                   OR ABS(net_amount - (gross_amount - discount)) > 0.001
                LIMIT 100
                """
            )
        ]
        duplicate_rows = [
            dict(row)
            for row in connection.execute(
                """
                SELECT order_id, product_id, COUNT(*) AS occurrences
                FROM order_items
                GROUP BY order_id, product_id
                HAVING COUNT(*) > 1
                ORDER BY occurrences DESC, order_id, product_id
                LIMIT 100
                """
            )
        ]
        database_items = [
            dict(row)
            for row in connection.execute(
                """
                SELECT
                    order_id, product_id, quantity, unit_price,
                    discount, gross_amount, net_amount
                FROM order_items
                """
            )
        ]

    anomalies.extend({
        "type": "Invalid database values",
        **row,
    } for row in invalid_rows)
    anomalies.extend({
        "type": "Duplicate order-product key",
        **row,
    } for row in duplicate_rows)

    source_rows = []
    if CLEANED_SALES_FILE.exists():
        with CLEANED_SALES_FILE.open(newline="", encoding="utf-8") as file:
            source_rows = list(csv.DictReader(file))

    exact_rows = []
    seen_rows = set()
    source_duplicate_count = 0
    for row in source_rows:
        signature = tuple(sorted(row.items()))
        if signature in seen_rows:
            source_duplicate_count += 1
            continue
        seen_rows.add(signature)
        exact_rows.append(row)

    if source_duplicate_count:
        source_label = (
            CLEANED_SALES_FILE.relative_to(BASE_DIR)
            if CLEANED_SALES_FILE.is_relative_to(BASE_DIR)
            else CLEANED_SALES_FILE.name
        )
        anomalies.append({
            "type": "Exact duplicate source rows",
            "occurrences": source_duplicate_count,
            "source": str(source_label),
        })

    def numeric_total(rows, column):
        return sum(float(row.get(column) or 0) for row in rows)

    source_by_key = {
        (row["order_id"], row["product_id"]): row
        for row in exact_rows
    }
    database_by_key = {
        (row["order_id"], row["product_id"]): row
        for row in database_items
    }
    missing_keys = sorted(set(source_by_key) - set(database_by_key))
    extra_keys = sorted(set(database_by_key) - set(source_by_key))
    mismatched_values = []
    for key in sorted(set(source_by_key) & set(database_by_key)):
        source_row = source_by_key[key]
        database_row = database_by_key[key]
        differences = {}
        for column in ("quantity", "unit_price", "discount", "gross_amount", "net_amount"):
            source_value = float(source_row.get(column) or 0)
            database_value = float(database_row.get(column) or 0)
            if abs(source_value - database_value) > 0.001:
                differences[column] = {
                    "source": source_value,
                    "database": database_value,
                }
        if differences:
            mismatched_values.append({
                "order_id": key[0],
                "product_id": key[1],
                "differences": differences,
            })

    source_quantity = numeric_total(exact_rows, "quantity")
    database_quantity = numeric_total(database_items, "quantity")
    source_net_sales = numeric_total(exact_rows, "net_amount")
    database_net_sales = numeric_total(database_items, "net_amount")
    checks = [
        {
            "name": "Unique order-product records",
            "source": len(source_by_key),
            "database": len(database_by_key),
            "difference": len(source_by_key) - len(database_by_key),
            "passed": not missing_keys and not extra_keys,
        },
        {
            "name": "Quantity",
            "source": round(source_quantity, 2),
            "database": round(database_quantity, 2),
            "difference": round(source_quantity - database_quantity, 2),
            "passed": abs(source_quantity - database_quantity) <= 0.001,
        },
        {
            "name": "Net sales",
            "source": round(source_net_sales, 2),
            "database": round(database_net_sales, 2),
            "difference": round(source_net_sales - database_net_sales, 2),
            "passed": abs(source_net_sales - database_net_sales) <= 0.001,
        },
    ]

    total_processed = sum(run["total_records"] for run in runs)
    successfully_loaded = sum(
        run["inserted_records"] + run["updated_records"] + run["skipped_records"]
        for run in runs
    )
    rejected_count = sum(run["rejected_records"] for run in runs)

    return {
        "summary": {
            "totalProcessed": total_processed or len(source_rows),
            "successfullyLoaded": successfully_loaded,
            "rejectedRecords": rejected_count or len(rejected),
            "anomalyCount": len(anomalies),
            "duplicateSourceRows": source_duplicate_count,
        },
        "anomalies": anomalies,
        "reconciliation": {
            "status": "MATCH" if all(check["passed"] for check in checks) else "MISMATCH",
            "checks": checks,
            "missingRecords": [
                {"order_id": key[0], "product_id": key[1]}
                for key in missing_keys[:100]
            ],
            "extraRecords": [
                {"order_id": key[0], "product_id": key[1]}
                for key in extra_keys[:100]
            ],
            "valueMismatches": mismatched_values[:100],
        },
        "runs": runs,
        "exceptions": rejected,
    }


@app.get("/api/pipeline-runs/{run_id}")
def pipeline_run_detail(run_id: str):
    if run_id.startswith("legacy-"):
        try:
            legacy_index = int(run_id[len("legacy-"):])
        except ValueError as error:
            raise HTTPException(status_code=404, detail="Pipeline run was not found") from error
        if not PIPELINE_LOG_FILE.exists():
            raise HTTPException(status_code=404, detail="Pipeline run was not found")
        with PIPELINE_LOG_FILE.open(newline="", encoding="utf-8") as file:
            legacy_runs = list(csv.DictReader(file))
        if legacy_index < 1 or legacy_index > len(legacy_runs):
            raise HTTPException(status_code=404, detail="Pipeline run was not found")
        row = legacy_runs[legacy_index - 1]
        started_at = row.get("start_time", "")
        completed_at = row.get("end_time", "")
        return {
            "run_id": run_id,
            "filename": row.get("filename", ""),
            "started_at": started_at,
            "completed_at": completed_at or None,
            "status": row.get("status", "UNKNOWN"),
            "total_records": int(row.get("records_read") or 0),
            "valid_records": max(
                0,
                int(row.get("records_read") or 0)
                - int(row.get("rejected") or 0),
            ),
            "rejected_records": int(row.get("rejected") or 0),
            "inserted_records": int(row.get("inserted") or 0),
            "updated_records": int(row.get("updated") or 0),
            "skipped_records": int(row.get("skipped") or 0),
            "error_message": row.get("error_message") or None,
            "duration_seconds": _duration_seconds(started_at, completed_at),
            "batches": [],
        }

    try:
        connection = connect_audit_database(read_only=True)
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="Pipeline run was not found") from error
    try:
        run = connection.execute(
            "SELECT * FROM pipeline_file_audit WHERE run_id = ?",
            (run_id,),
        ).fetchone()
        if run is None:
            raise HTTPException(status_code=404, detail="Pipeline run was not found")
        batches = [
            dict(row)
            for row in connection.execute(
                """
                SELECT *
                FROM pipeline_batch_audit
                WHERE run_id = ?
                ORDER BY batch_number
                """,
                (run_id,),
            )
        ]
        result = dict(run)
    finally:
        connection.close()

    result["duration_seconds"] = _duration_seconds(
        result["started_at"], result["completed_at"]
    )
    result["batches"] = batches
    return result
