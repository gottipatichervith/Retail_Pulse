from src.inventory_decisions import calculate_inventory_recommendation


def test_inventory_recommendation_reuses_existing_lead_time_and_coverage_rules():
    result = calculate_inventory_recommendation(
        daily_demand=1,
        current_stock=0,
        reorder_level=8,
        lead_time=4,
    )

    assert result["lead_time_demand"] == 4
    assert result["safety_stock"] == 1
    assert result["target_stock"] == 12
    assert result["recommended_order_quantity"] == 12
    assert result["stockout_risk"] == "CRITICAL"


def test_zero_forecast_does_not_create_a_reorder_or_overstock_claim():
    result = calculate_inventory_recommendation(
        daily_demand=0,
        current_stock=10,
        reorder_level=5,
        lead_time=3,
    )

    assert result["recommended_order_quantity"] == 0
    assert result["recommendation"] == "NO REORDER"
    assert result["overstock_risk"] == "NOT ASSESSABLE"
