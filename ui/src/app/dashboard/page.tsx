"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ShoppingBag, Store, Users } from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiCard } from "@/components/kpi-card";
import { EmptyState, PageError, PageLoading } from "@/components/page-state";
import { apiGet, buildQuery } from "@/lib/api";
import { formatCurrency, formatNumber } from "@/lib/format";

type Filters = { minDate: string; maxDate: string };
type Dashboard = {
  kpis: { net_sales: number; total_orders: number; customers: number; average_order_value: number };
  trend: Array<{ date: string; net_sales: number; orders: number }>;
  topProducts: Array<{ product_id: string; net_sales: number; units: number }>;
  storePerformance: Array<{ store_id: string; net_sales: number; orders: number; units: number }>;
};

export default function DashboardPage() {
  const [filters, setFilters] = useState<Filters | null>(null);
  const [data, setData] = useState<Dashboard | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => {
    apiGet<Filters>("/api/filters")
      .then((value) => {
        setFilters(value);
        setStartDate(value.minDate);
        setEndDate(value.maxDate);
      })
      .catch((reason) => setError(reason.message));
  }, []);

  useEffect(() => {
    if (!filters || !startDate || !endDate) return;
    apiGet<Dashboard>(`/api/dashboard${buildQuery({ start_date: startDate, end_date: endDate })}`)
      .then((value) => {
        setData(value);
        setLastUpdated(new Date());
      })
      .catch((reason) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [filters, startDate, endDate, refresh]);

  if (error) return <PageError message={error} onRetry={() => setRefresh((value) => value + 1)} />;
  if (loading || !data) return <PageLoading />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">Overview</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Executive Dashboard</h1>
          {lastUpdated && (
            <p className="mt-1 text-xs text-slate-400">
              Last updated {lastUpdated.toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
          <CalendarDays className="ml-1 h-4 w-4 text-slate-400" />
          <Input type="date" aria-label="Start date" value={startDate} min={filters?.minDate} max={endDate || filters?.maxDate} onChange={(event) => { setLoading(true); setError(""); setStartDate(event.target.value); }} className="h-8 w-[135px] border-0 shadow-none" />
          <span className="text-slate-300">—</span>
          <Input type="date" aria-label="End date" value={endDate} min={startDate || filters?.minDate} max={filters?.maxDate} onChange={(event) => { setLoading(true); setError(""); setEndDate(event.target.value); }} className="h-8 w-[135px] border-0 shadow-none" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Net Sales" value={formatCurrency(data.kpis.net_sales)} detail="Completed sales in selected range" icon={ShoppingBag} />
        <KpiCard title="Total Orders" value={formatNumber(data.kpis.total_orders)} detail="Unique orders" icon={CalendarDays} />
        <KpiCard title="Customers" value={formatNumber(data.kpis.customers)} detail="Unique customers" icon={Users} />
        <KpiCard title="Average Order Value" value={formatCurrency(data.kpis.average_order_value)} detail="Net sales per order" icon={Store} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card className="rounded-xl border-slate-200 shadow-sm">
          <CardHeader><CardTitle className="text-base">Sales Trend</CardTitle></CardHeader>
          <CardContent>
            {data.trend.length ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.trend}>
                    <defs />
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} minTickGap={30} />
                    <YAxis tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${value}`} />
                    <Tooltip formatter={(value) => [formatCurrency(Number(value)), "Net sales"]} />
                    <Area type="monotone" dataKey="net_sales" stroke="#4f46e5" strokeWidth={2.5} fill="#eef2ff" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : <EmptyState title="No sales found in this date range" />}
          </CardContent>
        </Card>
        <Card className="rounded-xl border-slate-200 shadow-sm">
          <CardHeader><CardTitle className="text-base">Top 5 Products</CardTitle></CardHeader>
          <CardContent>
            {data.topProducts.length ? (
              <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.topProducts} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" hide /><YAxis type="category" dataKey="product_id" tick={{ fontSize: 12, fill: "#475569" }} tickLine={false} axisLine={false} />
                <Tooltip formatter={(value) => [formatCurrency(Number(value)), "Net sales"]} />
                <Bar dataKey="net_sales" fill="#4f46e5" radius={[0, 6, 6, 0]} barSize={18} />
              </BarChart></ResponsiveContainer></div>
            ) : <EmptyState title="No product sales found" />}
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Store Performance</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {data.storePerformance.map((store) => (
            <div key={store.store_id} className="rounded-lg border border-slate-100 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between"><p className="font-semibold">{store.store_id}</p><span className="text-xs text-slate-400">{store.orders} orders</span></div>
              <p className="mt-3 text-xl font-bold">{formatCurrency(store.net_sales)}</p>
              <p className="mt-1 text-xs text-slate-500">{store.units} units sold</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
