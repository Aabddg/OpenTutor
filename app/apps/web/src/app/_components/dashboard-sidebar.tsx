"use client";

import { usePathname } from "next/navigation";
import { BookOpen, CalendarDays, LayoutGrid, Settings, Sparkles } from "lucide-react";
import type { HealthStatus } from "@/lib/api";

const NAV_ITEMS = [
  { path: "/", labelKey: "nav.dashboard", icon: Sparkles, exact: true },
  { path: "/spaces", labelKey: "home.yourSpaces", icon: LayoutGrid, exact: false },
  { path: "/plan", labelKey: "nav.plan", icon: CalendarDays, exact: false },
  { path: "/settings", labelKey: "nav.settings", icon: Settings, exact: false },
] as const;

function isActive(pathname: string, path: string, exact: boolean): boolean {
  if (exact) return pathname === path;
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function DashboardSidebar({
  health,
  t,
  onNavigate,
}: {
  health: HealthStatus | null;
  t: (key: string) => string;
  onNavigate: (path: string) => void;
}) {
  const pathname = usePathname();

  return (
    <aside className="w-full shrink-0 border-b border-border/60 bg-card p-4 md:w-[220px] md:border-b-0 md:border-r md:flex md:flex-col md:gap-6 md:p-5">
      <div className="flex items-center gap-2.5 px-1 py-1">
        <div className="size-8 rounded-xl bg-brand flex items-center justify-center">
          <BookOpen className="size-4 text-brand-foreground" />
        </div>
        <span className="text-base font-bold text-foreground tracking-tight">OpenTutor</span>
      </div>
      <nav className="mt-3 flex flex-wrap gap-1 md:mt-2 md:flex-col">
        {NAV_ITEMS.map(({ path, labelKey, icon: Icon, exact }) => {
          const active = isActive(pathname, path, exact);
          return (
            <button
              key={path}
              type="button"
              onClick={() => onNavigate(path)}
              className={`px-3 py-2.5 rounded-xl text-sm transition-colors text-left flex items-center gap-2 ${
                active
                  ? "font-medium bg-brand-muted text-brand"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" />
              {t(labelKey)}
            </button>
          );
        })}
      </nav>
      {health?.deployment_mode === "single_user" && (
        <span className="mt-3 inline-flex w-fit rounded-full bg-muted px-3 py-1.5 text-center text-[11px] font-medium text-muted-foreground md:mt-auto">
          {t("dashboard.singleUser")}
        </span>
      )}
    </aside>
  );
}
