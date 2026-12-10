import { AlertCircle, DatabaseZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function PageLoading() {
  return (
    <div className="space-y-6" aria-label="Loading dashboard">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-32 rounded-xl" />)}</div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

export function PageError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-[420px] items-center justify-center rounded-xl border border-rose-100 bg-white">
      <div className="max-w-sm text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600"><AlertCircle className="h-5 w-5" /></span>
        <h2 className="mt-4 text-lg font-semibold">Unable to load analytics</h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">{message}</p>
        <Button className="mt-5" onClick={onRetry}>Try again</Button>
      </div>
    </div>
  );
}

export function EmptyState({ title }: { title: string }) {
  return (
    <div className="flex min-h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white">
      <div className="text-center"><DatabaseZap className="mx-auto h-5 w-5 text-slate-400" /><p className="mt-3 text-sm font-medium text-slate-700">{title}</p></div>
    </div>
  );
}
