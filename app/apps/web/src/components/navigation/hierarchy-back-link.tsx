"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useT } from "@/lib/i18n-context";
import { resolveBackTarget } from "@/lib/navigation/back-target";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

interface HierarchyBackLinkProps {
  courseId?: string;
  className?: string;
  showIcon?: boolean;
  iconClassName?: string;
}

export function HierarchyBackLink({
  courseId,
  className,
  showIcon = true,
  iconClassName = "size-4",
}: HierarchyBackLinkProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useT();
  const target = resolveBackTarget(pathname, courseId, searchParams);

  return (
    <Link
      href={target.href}
      prefetch
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon-xs" }),
        "shrink-0 text-muted-foreground hover:text-foreground rounded-lg",
        className,
      )}
      title={t(target.labelKey)}
      aria-label={t(target.labelKey)}
    >
      {showIcon ? <ArrowLeft className={iconClassName} /> : null}
    </Link>
  );
}
