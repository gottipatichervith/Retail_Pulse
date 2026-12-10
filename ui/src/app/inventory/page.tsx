"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, PackageCheck, PackageX, Boxes } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { KpiCard } from "@/components/kpi-card";
import { EmptyState, PageError, PageLoading } from "@/components/page-state";
import { Input } from "@/components/ui/input";
import { apiGet, buildQuery } from "@/lib/api";
import { formatNumber } from "@/lib/format";

type Filters = { products: string[]; stores: string[] };
type Inventory = {
  summary: { totalProducts: number; lowStockItems: number; outOfStockItems: number };
  items: Array<{
    product_id: string;
    store_id: string;
    current_stock: number;
    reorder_level: number;
    lead_time_days: number;
    average_daily_demand: number;
    daysOfStockRemaining: number | null;
    reorderQuantity: number;
    status: "OUT_OF_STOCK" | "HIGH_RISK" | "REORDER" | "SUFFICIENT";
  }>;
};

const statusStyles = {
  OUT_OF_STOCK: "border-rose-200 bg-rose-50 text-rose-700",
  HIGH_RISK: "border-orange-200 bg-orange-50 text-orange-700",
  REORDER: "border-amber-200 bg-amber-50 text-amber-700",
  SUFFICIENT: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

export default function InventoryPage() {
  const [filters, setFilters] = useState<Filters | null>(null);
  const [data, setData] = useState<Inventory | null>(null);
  const [product, setProduct] = useState("all");
  const [store, setStore] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    apiGet<Filters>("/api/filters").then(setFilters).catch((reason) => setError(reason.message));
  }, []);

  useEffect(() => {
    const query = buildQuery({
      product_id: product === "all" ? undefined : product,
      store_id: store === "all" ? undefined : store,
    });
    apiGet<Inventory>(`/api/inventory${query}`)
      .then(setData)
      .catch((reason) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [product, store, refresh]);

  if (error) return <PageError message={error} onRetry={() => setRefresh((value) => value + 1)} />;
  if (loading || !data) return <PageLoading />;

  const visibleItems = data.items.filter((item) => {
    const searchText = search.trim().toLowerCase();
    const matchesSearch =
      searchText.length === 0 ||
      item.product_id.toLowerCase().includes(searchText) ||
      item.store_id.toLowerCase().includes(searchText);
    const matchesStatus = status === "all" || item.status === status;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">Planning</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Inventory Intelligence</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search product or store"
            aria-label="Search inventory"
            className="h-9 w-[190px] bg-white"
          />
          <Select value={status} onValueChange={(value) => setStatus(value ?? "all")}>
            <SelectTrigger className="h-9 w-[150px] bg-white">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="OUT_OF_STOCK">Out of Stock</SelectItem>
              <SelectItem value="HIGH_RISK">High Risk</SelectItem>
              <SelectItem value="REORDER">Reorder</SelectItem>
              <SelectItem value="SUFFICIENT">Sufficient</SelectItem>
            </SelectContent>
          </Select>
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
        <KpiCard title="Tracked Products" value={formatNumber(data.summary.totalProducts)} detail="Product-store combinations" icon={Boxes} />
        <KpiCard title="Low Stock" value={formatNumber(data.summary.lowStockItems)} detail="Reorder or high-risk items" icon={AlertTriangle} />
        <KpiCard title="Out of Stock" value={formatNumber(data.summary.outOfStockItems)} detail="Requires immediate attention" icon={PackageX} />
        <KpiCard title="Sufficient Stock" value={formatNumber(data.summary.totalProducts - data.summary.lowStockItems - data.summary.outOfStockItems)} detail="Currently above risk thresholds" icon={PackageCheck} />
      </div>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Stock and Reorder Recommendations</CardTitle></CardHeader>
        <CardContent>
          {visibleItems.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Store</TableHead>
                    <TableHead>Current Stock</TableHead>
                    <TableHead>Days Remaining</TableHead>
                    <TableHead>Daily Demand</TableHead>
                    <TableHead>Reorder Qty</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleItems.map((item) => (
                    <TableRow key={`${item.product_id}-${item.store_id}`}>
                      <TableCell className="font-medium">{item.product_id}</TableCell>
                      <TableCell>{item.store_id}</TableCell>
                      <TableCell>{formatNumber(item.current_stock)}</TableCell>
                      <TableCell>{item.daysOfStockRemaining === null ? "N/A" : `${item.daysOfStockRemaining} days`}</TableCell>
                      <TableCell>{item.average_daily_demand}</TableCell>
                      <TableCell>{formatNumber(item.reorderQuantity)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={statusStyles[item.status]}>
                          {item.status.replaceAll("_", " ")}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : <EmptyState title="No inventory records match your search or filters" />}
        </CardContent>
      </Card>
    </div>
  );
}
