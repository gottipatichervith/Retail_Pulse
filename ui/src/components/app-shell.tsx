"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Boxes, LayoutDashboard, Menu, PackageSearch, ShieldCheck, TrendingUp, Users, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const navigation = [
  { name: "Executive Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Sales Analytics", href: "/sales", icon: TrendingUp },
  { name: "Inventory Intelligence", href: "/inventory", icon: PackageSearch },
  { name: "Customer Insights", href: "/customers", icon: Users },
  { name: "Demand Forecasting", href: "/forecasting", icon: Activity },
  { name: "Data Quality & Pipeline Monitoring", href: "/quality", icon: ShieldCheck },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-slate-100 bg-slate-50/80 transition-transform duration-200 md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <Link href="/dashboard" className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white"><Boxes className="h-5 w-5" /></span>
            <div><p className="text-sm font-bold tracking-tight">RetailPulse</p><p className="text-[10px] uppercase tracking-[0.18em] text-slate-400">Analytics</p></div>
          </Link>
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen(false)} aria-label="Close navigation"><X className="h-4 w-4" /></Button>
        </div>
        <nav className="space-y-1 p-3">
          {navigation.map((item) => {
            const active = pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium leading-5 transition-colors duration-150 ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-white hover:text-slate-950"}`}>
                <Icon className="h-4 w-4 shrink-0" /><span className="min-w-0">{item.name}</span>
              </Link>
            );
          })}
        </nav>
      </aside>
      {open && <button className="fixed inset-0 z-30 bg-slate-950/20 md:hidden" onClick={() => setOpen(false)} aria-label="Close navigation overlay" />}
      <div className="md:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-100 bg-white/95 px-4 md:px-8">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu className="h-5 w-5" /></Button>
            <p className="text-lg font-bold tracking-tight text-slate-950">RetailPulse | Retail Intelligence Platform</p>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
