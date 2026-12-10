"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, PageError, PageLoading } from "@/components/page-state";
import { apiGet, buildQuery } from "@/lib/api";
import { formatCurrency, formatNumber } from "@/lib/format";

type Filters = { products: string[]; stores: string[]; minDate: string; maxDate: string };
type Sales = {
  monthly: Array<{ month: string; net_sales: number; orders: number; units: number; growth_percentage: number }>;
  products: Array<{ product_id: string; net_sales: number; units: number; contribution_percentage: number }>;
  stores: Array<{ store_id: string; net_sales: number; orders: number; average_order_value: number }>;
};

export default function SalesPage() {
  const [filters, setFilters] = useState<Filters | null>(null);
  const [data, setData] = useState<Sales | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [product, setProduct] = useState("all");
  const [store, setStore] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    apiGet<Filters>("/api/filters").then((value) => {
      setFilters(value); setStartDate(value.minDate); setEndDate(value.maxDate);
    }).catch((reason) => setError(reason.message));
  }, []);

  useEffect(() => {
    if (!filters || !startDate || !endDate) return;
    const query = buildQuery({ start_date: startDate, end_date: endDate, product_id: product === "all" ? undefined : product, store_id: store === "all" ? undefined : store });
    apiGet<Sales>(`/api/sales${query}`).then(setData).catch((reason) => setError(reason.message)).finally(() => setLoading(false));
  }, [filters, startDate, endDate, product, store, refresh]);

  if (error) return <PageError message={error} onRetry={() => setRefresh((value) => value + 1)} />;
  if (loading || !data) return <PageLoading />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">Performance</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Sales Analytics</h1>
          <p className="mt-1 text-xs text-slate-400">Filters update automatically</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" aria-label="Start date" value={startDate} onChange={(event) => { setLoading(true); setError(""); setStartDate(event.target.value); }} className="h-9 w-[140px] bg-white" />
          <Input type="date" aria-label="End date" value={endDate} onChange={(event) => { setLoading(true); setError(""); setEndDate(event.target.value); }} className="h-9 w-[140px] bg-white" />
          <Select value={product} onValueChange={(value) => { setLoading(true); setError(""); setProduct(value ?? "all"); }}><SelectTrigger className="h-9 w-[150px] bg-white"><SelectValue placeholder="Product" /></SelectTrigger><SelectContent><SelectItem value="all">All products</SelectItem>{filters?.products.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
          <Select value={store} onValueChange={(value) => { setLoading(true); setError(""); setStore(value ?? "all"); }}><SelectTrigger className="h-9 w-[150px] bg-white"><SelectValue placeholder="Store" /></SelectTrigger><SelectContent><SelectItem value="all">All stores</SelectItem>{filters?.stores.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card className="rounded-xl border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-base">Monthly Sales Trend</CardTitle></CardHeader><CardContent>
          {data.monthly.length ? <div className="h-80"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.monthly}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0"/><XAxis dataKey="month" tick={{fontSize:12,fill:"#64748b"}} tickLine={false} axisLine={false}/><YAxis tick={{fontSize:12,fill:"#64748b"}} tickLine={false} axisLine={false}/><Tooltip formatter={(value) => [formatCurrency(Number(value)), "Net sales"]}/><Area type="monotone" dataKey="net_sales" stroke="#4f46e5" strokeWidth={2.5} fill="#eef2ff"/></AreaChart></ResponsiveContainer></div> : <EmptyState title="No monthly sales found" />}
        </CardContent></Card>
        <Card className="rounded-xl border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-base">Month-over-Month</CardTitle></CardHeader><CardContent className="space-y-3">
          {data.monthly.map((month) => (
            <div key={month.month} className="flex items-center justify-between rounded-lg border border-slate-100 p-3"><div><p className="text-sm font-semibold">{month.month}</p><p className="mt-1 text-xs text-slate-400">{formatCurrency(month.net_sales)}</p></div><span className={`flex items-center gap-1 text-sm font-semibold ${month.growth_percentage >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{month.growth_percentage >= 0 ? <ArrowUpRight className="h-4 w-4"/> : <ArrowDownRight className="h-4 w-4"/>}{month.growth_percentage}%</span></div>
          ))}
          {!data.monthly.length && <EmptyState title="No growth data" />}
        </CardContent></Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="rounded-xl border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-base">Product Performance</CardTitle></CardHeader><CardContent>
          {data.products.length ? <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.products.slice(0, 7)} layout="vertical" margin={{left:8,right:16}}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0"/><XAxis type="number" hide/><YAxis type="category" dataKey="product_id" tick={{fontSize:12,fill:"#475569"}} tickLine={false} axisLine={false}/><Tooltip formatter={(value) => [formatCurrency(Number(value)), "Net sales"]}/><Bar dataKey="net_sales" fill="#4f46e5" radius={[0,6,6,0]} barSize={18}/></BarChart></ResponsiveContainer></div> : <EmptyState title="No product performance" />}
        </CardContent></Card>
        <Card className="rounded-xl border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-base">Product Ranking</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Rank</TableHead><TableHead>Product</TableHead><TableHead>Sales</TableHead><TableHead>Contribution</TableHead></TableRow></TableHeader><TableBody>{data.products.map((item,index)=><TableRow key={item.product_id}><TableCell className="font-medium">{index+1}</TableCell><TableCell>{item.product_id}</TableCell><TableCell>{formatCurrency(item.net_sales)}</TableCell><TableCell>{item.contribution_percentage}%</TableCell></TableRow>)}</TableBody></Table>{!data.products.length && <EmptyState title="No ranked products" />}</CardContent></Card>
      </div>

      <Card className="rounded-xl border-slate-200 shadow-sm"><CardHeader><CardTitle className="text-base">Store Comparison</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>Store</TableHead><TableHead>Net Sales</TableHead><TableHead>Orders</TableHead><TableHead>Average Order Value</TableHead></TableRow></TableHeader><TableBody>{data.stores.map((item)=><TableRow key={item.store_id}><TableCell className="font-medium">{item.store_id}</TableCell><TableCell>{formatCurrency(item.net_sales)}</TableCell><TableCell>{formatNumber(item.orders)}</TableCell><TableCell>{formatCurrency(item.average_order_value)}</TableCell></TableRow>)}</TableBody></Table>{!data.stores.length && <EmptyState title="No store comparison" />}</CardContent></Card>
    </div>
  );
}
