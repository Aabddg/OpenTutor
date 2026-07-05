"use client";

import { lazy, Suspense } from "react";
import type { BlockComponentProps } from "@/lib/block-system/registry";
import { BlockSkeleton } from "@/components/shared/block-skeleton";

const ForecastView = lazy(() =>
  import("@/components/sections/analytics/forecast-view").then((m) => ({ default: m.ForecastView })),
);

export default function ForecastBlock({ courseId }: BlockComponentProps) {
  return (
    <Suspense fallback={<BlockSkeleton />}>
      <ForecastView courseId={courseId} />
    </Suspense>
  );
}
