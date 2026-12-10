"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CircleCheck, CircleX, DatabaseZap, Eye } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table";
import { KpiCard } from "@/components/kpi-card";
import { EmptyState, PageError, PageLoading } from "@/components/page-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiGet } from "@/lib/api";
import { formatNumber } from "@/lib/format";

type PipelineRun = {
  run_id: string;
  filename: string;
  started_at: string;
  completed_at: string | null;
  status: string;
  total_records: number;
  valid_records: number;
  rejected_records: number;
  inserted_records: number;
  updated_records: number;
  skipped_records: number;
  error_message: string | null;
  duration_seconds: number | null;
  source: string;
};
type DataQuality = {
  summary: {
    totalProcessed: number;
    successfullyLoaded: number;
    rejectedRecords: number;
    anomalyCount: number;
    duplicateSourceRows: number;
  };
  anomalies: Array<Record<string, string | number | null>>;
  reconciliation: {
    status: string;
    checks: Array<{
      name: string;
      source: number;
      database: number;
      difference: number;
      passed: boolean;
    }>;
    missingRecords: Array<{ order_id: string; product_id: string }>;
    extraRecords: Array<{ order_id: string; product_id: string }>;
    valueMismatches: Array<Record<string, string | number | null>>;
  };
  runs: PipelineRun[];
  exceptions: Array<Record<string, string | number | null>>;
};
type PipelineRunDetail = PipelineRun & {
  batches: Array<Record<string, string | number | null>>;
};

const checkColumns: DataColumn<DataQuality["reconciliation"]["checks"][number]>[] = [
  { id: "name", header: "Check", value: (row) => row.name },
  { id: "source", header: "Source", value: (row) => row.source },
  { id: "database", header: "Database", value: (row) => row.database },
  { id: "difference", header: "Difference", value: (row) => row.difference },
  { id: "status", header: "Status", value: (row) => row.passed ? "PASS" : "MISMATCH" },
];

const anomalyColumns: DataColumn<DataQuality["anomalies"][number]>[] = [
  { id: "type", header: "Anomaly", value: (row) => row.type ?? "Data anomaly" },
  { id: "order", header: "Order", value: (row) => row.order_id ?? "" },
  { id: "product", header: "Product", value: (row) => row.product_id ?? "" },
  { id: "quantity", header: "Quantity", value: (row) => row.quantity ?? "" },
  { id: "occurrences", header: "Occurrences", value: (row) => row.occurrences ?? "" },
  { id: "source", header: "Source", value: (row) => row.source ?? "" },
];

const exceptionColumns: DataColumn<DataQuality["exceptions"][number]>[] = [
  { id: "order", header: "Order", value: (row) => row.order_id ?? "" },
  { id: "date", header: "Order Date", value: (row) => row.order_date ?? "" },
  { id: "product", header: "Product", value: (row) => row.product_id ?? "" },
  { id: "store", header: "Store", value: (row) => row.store_id ?? "" },
  { id: "reason", header: "Exception", value: (row) => row.rejection_reason ?? "" },
];

export default function QualityPage() {
  const [data, setData] = useState<DataQuality | null>(null);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [runDetail, setRunDetail] = useState<PipelineRunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [refresh, setRefresh] = useState(0);

  const runColumns: DataColumn<PipelineRun>[] = [
    { id: "file", header: "File", value: (row) => row.filename },
    { id: "started", header: "Started", value: (row) => row.started_at },
    { id: "status", header: "Status", value: (row) => row.status },
    { id: "records", header: "Processed", value: (row) => row.total_records },
    { id: "loaded", header: "Loaded", value: (row) => row.inserted_records + row.updated_records + row.skipped_records },
    { id: "rejected", header: "Rejected", value: (row) => row.rejected_records },
    { id: "duration", header: "Duration (sec)", value: (row) => row.duration_seconds },
    {
      id: "inspect",
      header: "Details",
      value: () => "",
      render: (row) => (
        <Button variant="outline" size="sm" onClick={() => {
          if (selectedRunId === row.run_id) return;
          setDetailLoading(true);
          setDetailError("");
          setRunDetail(null);
          setSelectedRunId(row.run_id);
        }}>
          <Eye className="mr-1 h-3.5 w-3.5" /> Inspect
        </Button>
      ),
    },
  ];

  useEffect(() => {
    apiGet<DataQuality>("/api/data-quality")
      .then(setData)
      .catch((reason) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    if (!selectedRunId) return;
    apiGet<PipelineRunDetail>(`/api/pipeline-runs/${encodeURIComponent(selectedRunId)}`)
      .then(setRunDetail)
      .catch((reason) => setDetailError(reason.message))
      .finally(() => setDetailLoading(false));
  }, [selectedRunId]);

  if (error) return <PageError message={error} onRetry={() => { setError(""); setLoading(true); setRefresh((value) => value + 1); }} />;
  if (loading || !data) return <PageLoading />;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">Reliability</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Data Quality &amp; Pipeline Monitoring</h1>
        <p className="mt-1 text-xs text-slate-500">Record totals cover recorded pipeline runs; a record processed again is counted again.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Processed" value={formatNumber(data.summary.totalProcessed)} detail="Across recorded pipeline runs" icon={DatabaseZap} />
        <KpiCard title="Successfully Loaded" value={formatNumber(data.summary.successfullyLoaded)} detail="Inserted, updated, or skipped" icon={CircleCheck} />
        <KpiCard title="Rejected" value={formatNumber(data.summary.rejectedRecords)} detail="Recorded rejected rows" icon={CircleX} />
        <KpiCard title="Data Anomalies" value={formatNumber(data.summary.anomalyCount)} detail={`${formatNumber(data.summary.duplicateSourceRows)} exact source duplicates`} icon={AlertTriangle} />
      </div>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            Reconciliation
            <Badge variant="outline" className={data.reconciliation.status === "MATCH" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}>
              {data.reconciliation.status}
            </Badge>
          </CardTitle>
          <CardDescription>Compares cleaned source records with the current database contents.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.reconciliation.checks.length
            ? <DataTable rows={data.reconciliation.checks} columns={checkColumns} rowKey={(row) => row.name} searchPlaceholder="Search reconciliation checks" />
            : <EmptyState title="Reconciliation checks are unavailable" />}
          {(data.reconciliation.missingRecords.length > 0 || data.reconciliation.extraRecords.length > 0 || data.reconciliation.valueMismatches.length > 0) && (
            <div className="grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
              <p>Missing from database: <strong>{data.reconciliation.missingRecords.length}</strong></p>
              <p>Extra in database: <strong>{data.reconciliation.extraRecords.length}</strong></p>
              <p>Value mismatches: <strong>{data.reconciliation.valueMismatches.length}</strong></p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Pipeline Execution History</CardTitle></CardHeader>
        <CardContent>
          {data.runs.length
            ? <DataTable rows={data.runs} columns={runColumns} rowKey={(row) => row.run_id} searchPlaceholder="Search pipeline runs" />
            : <EmptyState title="No pipeline runs have been recorded" />}
        </CardContent>
      </Card>

      {selectedRunId && (
        <Card className="rounded-xl border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Pipeline Run Details</CardTitle>
            <CardDescription>Run ID: {selectedRunId}</CardDescription>
          </CardHeader>
          <CardContent>
            {detailLoading ? <p className="text-sm text-slate-500">Loading run details…</p>
              : detailError ? <p className="text-sm text-rose-700">{detailError}</p>
                : runDetail ? (
                  <div className="space-y-4">
                    <div className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
                      <p><span className="text-slate-500">File:</span> {runDetail.filename}</p>
                      <p><span className="text-slate-500">Status:</span> {runDetail.status}</p>
                      <p><span className="text-slate-500">Started:</span> {runDetail.started_at}</p>
                      <p><span className="text-slate-500">Error:</span> {runDetail.error_message || "None recorded"}</p>
                    </div>
                    {runDetail.batches.length
                      ? <DataTable rows={runDetail.batches} columns={[
                          { id: "batch", header: "Batch", value: (row) => row.batch_number ?? "" },
                          { id: "status", header: "Status", value: (row) => row.status ?? "" },
                          { id: "records", header: "Records", value: (row) => row.records_read ?? 0 },
                          { id: "rejected", header: "Rejected", value: (row) => row.rejected_records ?? 0 },
                          { id: "error", header: "Error", value: (row) => row.error_message ?? "" },
                        ]} rowKey={(row) => String(row.batch_audit_id)} searchPlaceholder="Search batches" />
                      : <EmptyState title="No per-batch details are available for this legacy log entry" />}
                  </div>
                ) : <EmptyState title="Select a pipeline run to inspect its details" />}
          </CardContent>
        </Card>
      )}

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Data Anomalies</CardTitle></CardHeader>
        <CardContent>
          {data.anomalies.length
            ? <DataTable rows={data.anomalies} columns={anomalyColumns} rowKey={(row, index) => `${String(row.type)}-${String(row.order_id ?? index)}`} searchPlaceholder="Search anomalies" />
            : <EmptyState title="No anomalies found in current checks" />}
        </CardContent>
      </Card>

      <Card className="rounded-xl border-slate-200 shadow-sm">
        <CardHeader><CardTitle className="text-base">Rejected Records &amp; Exceptions</CardTitle></CardHeader>
        <CardContent>
          {data.exceptions.length
            ? <DataTable rows={data.exceptions} columns={exceptionColumns} rowKey={(row, index) => `${String(row.order_id ?? index)}-${String(row.product_id ?? "")}`} searchPlaceholder="Search rejected records" />
            : <EmptyState title="No rejected records are available" />}
        </CardContent>
      </Card>
    </div>
  );
}
