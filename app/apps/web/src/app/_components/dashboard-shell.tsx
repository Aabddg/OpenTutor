"use client";

import type { ReactNode } from "react";
import type { HealthStatus } from "@/lib/api";
import { DashboardSidebar } from "./dashboard-sidebar";

export function DashboardShell({
  health,
  t,
  onNavigate,
  children,
}: {
  health: HealthStatus | null;
  t: (key: string) => string;
  onNavigate: (path: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <div className="flex min-h-screen flex-col md:flex-row">
        <DashboardSidebar health={health} t={t} onNavigate={onNavigate} />
        <main className="flex-1 overflow-y-auto scrollbar-thin">
          <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 md:px-10 md:py-12">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
