"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CalendarDays, Gauge, TrendingUp } from "lucide-react";
import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DataTable, type DataColumn } from "@/components/data-table";
import { KpiCard } from "@/components/kpi-card";
import { EmptyState, PageError, PageLoading } from "@/components/page-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, buildQuery } from "@/lib/api";
import { formatNumber } from "@/lib/format";

type Filters = { products: string[]; stores: string[] };
type ForecastData = {
  validationDays: number;
  future30DayAvailable: boolean;
  selectedModel: string | null;
  metrics: Array<{
    model: string;
    MAE: number;
    RMSE: number;
    MAPE_percent: number | null;
    test_records: number;
    zero_actual_records: number;
  }>;
  history: Array<{ date: string; actual: number; predicted: number }>;
  productForecasts: Array<{
    date: string;
    product_id: string;
    store_id: string;
    actual: number;
    predicted: number;
  }>;
  inventoryRecommendations: Array<{
    product_id: string;
    store_id: string;
    current_stock: number;
    daily_forecast: number;
    lead_time_days: number;
    recommended_order_quantity: number;
    stockout_risk: string;
    recommendation: string;
  }>;
};

const metricColumns: DataColumn<ForecastData["metrics"][number]>[] = [
  { id: "model", header: "Model", value: (row) => row.model },
  { id: "mae", header: "MAE", value: (row) => row.MAE },
  { id: "rmse", header: "RMSE", value: (row) => row.RMSE },
  { id: "mape", header: "MAPE", value: (row) => row.MAPE_percent, render: (row) => row.MAPE_percent === null ? "N/A" : `${row.MAPE_percent}%` },
  { id: "records", header: "Test Records", value: (row) => row.test_records },
  { id: "zeros", header: "Zero Actuals", value: (row) => row.zero_actual_records },
];

const recommendationColumns: DataColumn<ForecastData["inventoryRecommendations"][number]>[] = [
  { id: "product", header: "Product", value: (row) => row.product_id },
  { id: "store", header: "Store", value: (row) => row.store_id },
  { id: "stock", header: "Current Stock", value: (row) => row.current_stock },
  { id: "daily", header: "Estimated Daily Demand", value: (row) => row.daily_forecast },
  { id: "lead", header: "Lead Time (Days)", value: (row) => row.lead_time_days },
  { id: "quantity", header: "Recommended Order", value: (row) => row.recommended_order_quantity },
  { id: "risk", header: "Stockout Risk", value: (row) => row.stockout_risk },
  { id: "recommendation", header: "Action", value: (row) => row.recommendation },
];

const productForecastColumns: DataColumn<ForecastData["productForecasts"][number]>[] = [
  { id: "date", header: "Date", value: (row) => row.date },
  { id: "product", header: "Product", value: (row) => row.product_id },
  { id: "store", header: "Store", value: (row) => row.store_id },
  { id: "actual", header: "Actual Units", value: (row) => row.actual },
  { id: "predicted", header: "Predicted Units", value: (row) => row.predicted },
];

export default function ForecastingPage() {
  const [filters, setFilters] = useState<Filters | null>(null);
  const [data, setData] = useState<ForecastData | null>(null);
  const [product, setProduct] = useState("all");
  const [store, setStore] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    apiGet<Filters>("/api/filters")
      .then(setFilters)
      .catch((reason) => setError(reason.message));
  }, []);

  useEffect(() => {
    if (!filters) return;
    const query = buildQuery({
      product_id: product === "all" ? undefined : product,
      store_id: store === "all" ? undefined : store,
    });
    apiGet<ForecastData>(`/api/forecasting${query}`)
      .then(setData)
      .catch((reason) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [filters, product, store, refresh]);

  if (error) return <PageError message={error} onRetry={() => { setError(""); setLoading(true); setRefresh((value) => value + 1); }} />;
  if (loading || !data) return <PageLoading />;

  const actualTotal = data.history.reduce((total, point) => total + point.actual, 0);
  const predictedTotal = data.history.reduce((total, point) => total + point.predicted, 0);
  const bestMetrics = data.metrics[0];
  const highRiskCount = data.inventoryRecommendations.filter(
    (item) => item.stockout_risk === "HIGH" || item.stockout_risk === "CRITICAL",
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">Planning</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Demand Forecasting</h1>
          <p className="mt-1 text-xs text-slate-500">The chart and accuracy metrics use the saved historical holdout, not future actuals.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={product} onValueChange={(value) => { setLoading(true); setError(""); setProduct(value ?? "all"); }}>
            <SelectTrigger className="h-9 w-[150px] bg-white"><SelectValue placeholder="Product" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All products</SelectItem>{filters?.products.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={store} onValueChange={(value) => { setLoading(true); setError(""); setStore(value ?? "all"); }}>
            <SelectTrigger className="h-9 w-[150px] bg-white"><SelectValue placeholder="Store" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All stores</SelectItem>{filters?.stores.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Validation Window" value={data.history.length ? `${data.validationDays} days` : "N/A"} detail="Historical forecast test period" icon={CalendarDays} />
        <KpiCard title="Best Model MAE" value={bestMetrics ? formatNumber(bestMetrics.MAE) : "N/A"} detail={bestMetrics?.model ?? "No forecast metrics"} icon={Gauge} />
        <KpiCard title="7-Day Actual / Predicted" value={data.history.length ? `${formatNumber(actualTotal)} / ${formatNumber(predictedTotal)}` : "N/A"} detail="Units across the validation window" icon={TrendingUp} />
        <KpiCard title="High Stockout Risks" value={formatNumber(highRiskCount)} detail="Based on existing forecast recommendations" icon={AlertTriangle} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card className="rounded-xl border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Historical Sales vs Predicted Demand</CardTitle>
            <CardDescription>Selected model: {data.selectedModel ?? "No model available"}; seven-day historical holdout.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.history.length ? (
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.history}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="actual" name="Actual units" stroke="#4f46e5" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="predicted" name="Predicted units" stroke="#64748b" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <EmptyState title="No forecast results match these filters" />}
          </CardContent>
        </Card>
        <Card className="rounded-xl border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">30-Day Demand</CardTitle>
            <CardDescription>Future 30-day forecasts are not available in the validated model outputs.</CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState title="30-day prediction unavailable" />
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Forecast Accuracy</CardTitle>
          <CardDescription>MAPE excludes zero-actual rows; interpret it carefully because demand is intermittent.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.metrics.length
            ? <DataTable rows={data.metrics} columns={metricColumns} rowKey={(row) => row.model} searchPlaceholder="Search forecast models" />
            : <EmptyState title="No accuracy metrics available" />}
        </CardContent>
      </Card>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Product-Wise Forecast Results</CardTitle>
          <CardDescription>Actual and predicted units for each product and store in the historical validation window.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.productForecasts.length
            ? <DataTable rows={data.productForecasts} columns={productForecastColumns} rowKey={(row) => `${row.date}-${row.product_id}-${row.store_id}`} searchPlaceholder="Search product forecast results" />
            : <EmptyState title="No product-level forecasts match these filters" />}
        </CardContent>
      </Card>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Forecast-Based Inventory Recommendations</CardTitle>
          <CardDescription>Uses the selected model’s historical validation demand with current stock; review recommendations before ordering.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.inventoryRecommendations.length
            ? <DataTable rows={data.inventoryRecommendations} columns={recommendationColumns} rowKey={(row) => `${row.product_id}-${row.store_id}`} searchPlaceholder="Search product or store" />
            : <EmptyState title="No recommendations available for these filters" />}
        </CardContent>
      </Card>
    </div>
  );
}
