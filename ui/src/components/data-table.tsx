"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";

export type DataColumn<T> = {
  id: string;
  header: string;
  value: (row: T) => string | number | null;
  render?: (row: T) => ReactNode;
};

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  searchPlaceholder = "Search records",
  pageSize = 10,
}: {
  rows: T[];
  columns: DataColumn<T>[];
  rowKey: (row: T, index: number) => string;
  searchPlaceholder?: string;
  pageSize?: number;
}) {
  const [query, setQuery] = useState("");
  const [sortColumn, setSortColumn] = useState("");
  const [descending, setDescending] = useState(false);
  const [page, setPage] = useState(0);

  const filteredRows = useMemo(() => {
    const search = query.trim().toLowerCase();
    const matching = search
      ? rows.filter((row) =>
          columns.some((column) =>
            String(column.value(row) ?? "").toLowerCase().includes(search),
          ),
        )
      : rows;
    const column = columns.find((item) => item.id === sortColumn);
    if (!column) return matching;
    return [...matching].sort((first, second) => {
      const firstValue = column.value(first);
      const secondValue = column.value(second);
      const comparison =
        typeof firstValue === "number" && typeof secondValue === "number"
          ? firstValue - secondValue
          : String(firstValue ?? "").localeCompare(String(secondValue ?? ""), undefined, {
              numeric: true,
              sensitivity: "base",
            });
      return descending ? -comparison : comparison;
    });
  }, [columns, descending, query, rows, sortColumn]);

  const pageCount = Math.ceil(filteredRows.length / pageSize);
  const visibleRows = filteredRows.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <div className="space-y-3">
      <Input
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(0);
        }}
        placeholder={searchPlaceholder}
        aria-label={searchPlaceholder}
        className="h-9 max-w-sm bg-white"
      />
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((column) => (
                <TableHead key={column.id}>
                  <Button
                    variant="ghost"
                    className="-ml-2 h-8 px-2"
                    onClick={() => {
                      if (sortColumn === column.id) {
                        setDescending((value) => !value);
                      } else {
                        setSortColumn(column.id);
                        setDescending(false);
                      }
                    }}
                    aria-label={`Sort by ${column.header}`}
                  >
                    {column.header}
                    {sortColumn === column.id ? (
                      descending ? <ArrowDown className="ml-1 h-3.5 w-3.5" /> : <ArrowUp className="ml-1 h-3.5 w-3.5" />
                    ) : <ChevronsUpDown className="ml-1 h-3.5 w-3.5 text-slate-400" />}
                  </Button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleRows.map((row, index) => (
              <TableRow key={rowKey(row, index)}>
                {columns.map((column) => (
                  <TableCell key={column.id}>
                    {column.render ? column.render(row) : column.value(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          {filteredRows.length
            ? `Showing ${page * pageSize + 1}-${Math.min((page + 1) * pageSize, filteredRows.length)} of ${filteredRows.length}`
            : "No matching records"}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((value) => Math.max(0, value - 1))}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page + 1 >= pageCount}
            onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
