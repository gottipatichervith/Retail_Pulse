"use client";

import { useEffect, useState } from "react";
import { Users, UserRoundCheck, UserRoundX, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DataTable, type DataColumn } from "@/components/data-table";
import { KpiCard } from "@/components/kpi-card";
import { EmptyState, PageError, PageLoading } from "@/components/page-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, buildQuery } from "@/lib/api";
import { formatCurrency, formatNumber } from "@/lib/format";

type Filters = { minDate: string; maxDate: string };
type Customer = {
  customer_id: string;
  total_orders: number;
  units_purchased: number;
  net_spending: number;
  first_purchase_date: string;
  most_recent_purchase_date: string;
  average_order_value: number;
  recency_days: number;
  customer_segment: string;
  recent_orders?: number;
  previous_orders?: number;
};
type CustomerInsights = {
  summary: {
    totalCustomers: number;
    repeatCustomers: number;
    oneTimeCustomers: number;
    averageOrderValue: number;
    historicalCustomerValue: number;
  };
  segments: Array<{ segment: string; customers: number }>;
  customers: Customer[];
  topCustomers: Customer[];
  cohorts: Array<{
    cohort_month: string;
    activity_month: string;
    month_number: number;
    cohort_size: number;
    active_customers: number;
    retention_rate_pct: number;
  }>;
  decliningCustomers: Customer[];
  decliningActivitySupported: boolean;
};

const segments = [
  "High Value",
  "At Risk",
  "Recent Low Engagement",
  "Low Engagement",
];

const customerColumns: DataColumn<Customer>[] = [
  { id: "customer", header: "Customer", value: (row) => row.customer_id },
  { id: "segment", header: "Segment", value: (row) => row.customer_segment },
  { id: "orders", header: "Orders", value: (row) => row.total_orders },
  { id: "spend", header: "Spend", value: (row) => row.net_spending, render: (row) => formatCurrency(row.net_spending) },
  { id: "aov", header: "Average Order Value", value: (row) => row.average_order_value, render: (row) => formatCurrency(row.average_order_value) },
  { id: "recent", header: "Last Purchase", value: (row) => row.most_recent_purchase_date },
];

const cohortColumns: DataColumn<CustomerInsights["cohorts"][number]>[] = [
  { id: "cohort", header: "Cohort", value: (row) => row.cohort_month },
  { id: "month", header: "Month Number", value: (row) => row.month_number },
  { id: "active", header: "Active Customers", value: (row) => row.active_customers },
  { id: "size", header: "Cohort Size", value: (row) => row.cohort_size },
  { id: "retention", header: "Retention", value: (row) => row.retention_rate_pct, render: (row) => `${row.retention_rate_pct}%` },
];

const declineColumns: DataColumn<Customer>[] = [
  { id: "customer", header: "Customer", value: (row) => row.customer_id },
  { id: "segment", header: "Segment", value: (row) => row.customer_segment },
  { id: "previous", header: "Previous 30 Days", value: (row) => row.previous_orders ?? 0 },
  { id: "recent", header: "Latest 30 Days", value: (row) => row.recent_orders ?? 0 },
];

export default function CustomersPage() {
  const [filters, setFilters] = useState<Filters | null>(null);
  const [data, setData] = useState<CustomerInsights | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [segment, setSegment] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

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
    const query = buildQuery({
      start_date: startDate,
      end_date: endDate,
      segment: segment === "all" ? undefined : segment,
    });
    apiGet<CustomerInsights>(`/api/customer-insights${query}`)
      .then(setData)
      .catch((reason) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [filters, startDate, endDate, segment, refresh]);

  if (error) return <PageError message={error} onRetry={() => { setError(""); setLoading(true); setRefresh((value) => value + 1); }} />;
  if (loading || !data) return <PageLoading />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">Customers</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Customer Insights</h1>
          <p className="mt-1 text-xs text-slate-500">Segments use the existing spend and recency rules; order frequency is shown separately.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" aria-label="Start date" value={startDate} min={filters?.minDate} max={endDate} onChange={(event) => { setLoading(true); setError(""); setStartDate(event.target.value); }} className="h-9 w-[140px] bg-white" />
          <Input type="date" aria-label="End date" value={endDate} min={startDate} max={filters?.maxDate} onChange={(event) => { setLoading(true); setError(""); setEndDate(event.target.value); }} className="h-9 w-[140px] bg-white" />
          <Select value={segment} onValueChange={(value) => { setLoading(true); setError(""); setSegment(value ?? "all"); }}>
            <SelectTrigger className="h-9 w-[210px] bg-white"><SelectValue placeholder="Customer segment" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All segments</SelectItem>
              {segments.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Customers" value={formatNumber(data.summary.totalCustomers)} detail="With purchases in selected dates" icon={Users} />
        <KpiCard title="Repeat Customers" value={formatNumber(data.summary.repeatCustomers)} detail="More than one eligible order" icon={UserRoundCheck} />
        <KpiCard title="One-time Customers" value={formatNumber(data.summary.oneTimeCustomers)} detail="One eligible order in range" icon={UserRoundX} />
        <KpiCard title="Average Order Value" value={formatCurrency(data.summary.averageOrderValue)} detail="Weighted across selected customers" icon={Wallet} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Card className="rounded-xl border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Customer Segments</CardTitle>
            <CardDescription>Existing RetailPulse segment labels based on spend and purchase recency.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.segments.some((item) => item.customers > 0) ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.segments} margin={{ left: 8, right: 12, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="segment" interval={0} angle={-12} textAnchor="end" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Bar dataKey="customers" name="Customers" fill="#4f46e5" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <EmptyState title="No customers in this date range" />}
          </CardContent>
        </Card>
        <Card className="rounded-xl border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Historical Customer Value</CardTitle>
            <CardDescription>Observed net spend in the selected period; this is not a prediction of future revenue.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-3xl font-bold tracking-tight text-slate-950">{formatCurrency(data.summary.historicalCustomerValue)}</p>
            <p className="text-sm text-slate-500">Purchase frequency and average order value are calculated from completed sales in the selected range.</p>
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Top 10 Customers by Spending</CardTitle></CardHeader>
        <CardContent>
          {data.topCustomers.length
            ? <DataTable rows={data.topCustomers} columns={customerColumns} rowKey={(row) => row.customer_id} searchPlaceholder="Search top customers" />
            : <EmptyState title="No customer spending to show" />}
        </CardContent>
      </Card>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Customer Cohort Retention</CardTitle></CardHeader>
        <CardContent>
          {data.cohorts.length
            ? <DataTable rows={data.cohorts} columns={cohortColumns} rowKey={(row) => `${row.cohort_month}-${row.month_number}`} searchPlaceholder="Search cohorts" />
            : <EmptyState title="No cohort retention data for this date range" />}
        </CardContent>
      </Card>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Declining Purchasing Activity</CardTitle>
          <CardDescription>Compares each repeat customer’s orders in the previous 30 days with the latest 30 days.</CardDescription>
        </CardHeader>
        <CardContent>
          {!data.decliningActivitySupported
            ? <EmptyState title="Insufficient repeat-purchase history to identify declining activity" />
            : data.decliningCustomers.length
              ? <DataTable rows={data.decliningCustomers} columns={declineColumns} rowKey={(row) => row.customer_id} searchPlaceholder="Search customers with declining activity" />
              : <EmptyState title="No declining repeat-customer activity found" />}
        </CardContent>
      </Card>
    </div>
  );
}
