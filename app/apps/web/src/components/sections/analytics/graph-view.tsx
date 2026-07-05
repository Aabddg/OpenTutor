"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { select } from "d3-selection";
import { zoom, type ZoomBehavior } from "d3-zoom";
import type { Simulation } from "d3-force";
import { useT, useTF } from "@/lib/i18n-context";
import {
  getKnowledgeGraph,
  getFeatureFlags,
  type KnowledgeGraphEdge,
  type KnowledgeGraphNode,
} from "@/lib/api";
import { buildContentTreeGraph } from "@/lib/content-tree-graph";
import { trackApiFailure } from "@/lib/error-telemetry";
import { Button } from "@/components/ui/button";
import {
  buildFocusedGraph,
  createInitialLayout,
  linkStrokeStyle,
  startForceSimulation,
  WIDTH,
  HEIGHT,
  type SimNode,
} from "./graph-simulation";
import type { ContentNode } from "@/lib/api";

type GraphSource = "loom" | "content-tree";

interface GraphViewProps {
  courseId: string;
  contentTree?: ContentNode[];
  focusTerms?: string[];
  focusNodeId?: string | null;
  focusLabel?: string | null;
  maxNodes?: number;
}

function nodeFill(node: SimNode, selected: boolean, focused: boolean): string {
  if (selected || focused) {
    return node.color && node.color !== "#94A3B8" ? node.color : "hsl(var(--primary))";
  }
  if (node.type === "module") {
    return "hsl(var(--muted-foreground) / 0.35)";
  }
  if (node.color && node.color !== "#94A3B8") {
    return node.color;
  }
  return `hsl(var(--muted-foreground) / ${0.35 + node.mastery * 0.45})`;
}

function statusLabel(status: string, t: (key: string) => string): string {
  const key = `graph.status.${status}`;
  const translated = t(key);
  return translated === key ? status : translated;
}

function isEdgeHighlighted(
  edge: KnowledgeGraphEdge,
  selectedId: string | null,
  focusedIds: Set<string>,
): boolean {
  if (!selectedId && focusedIds.size === 0) return false;
  return (
    edge.source === selectedId
    || edge.target === selectedId
    || focusedIds.has(edge.source)
    || focusedIds.has(edge.target)
  );
}

export function GraphView({
  courseId,
  contentTree = [],
  focusTerms,
  focusNodeId,
  focusLabel,
  maxNodes = 24,
}: GraphViewProps) {
  const t = useT();
  const tf = useTF();
  const patternId = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomLayerRef = useRef<SVGGElement>(null);
  const simulationRef = useRef<Simulation<SimNode, undefined> | null>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [nodes, setNodes] = useState<SimNode[]>([]);
  const [edges, setEdges] = useState<KnowledgeGraphEdge[]>([]);
  const [seedIds, setSeedIds] = useState<Set<string>>(new Set());
  const [graphEpoch, setGraphEpoch] = useState(0);
  const [selected, setSelected] = useState<SimNode | null>(null);
  const [featureEnabled, setFeatureEnabled] = useState<boolean | null>(null);
  const [graphSource, setGraphSource] = useState<GraphSource | null>(null);
  const [loading, setLoading] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const focusTermsKey = useMemo(() => (focusTerms ?? []).join("|"), [focusTerms]);

  useEffect(() => {
    getFeatureFlags()
      .then((flags) => setFeatureEnabled(flags.loom))
      .catch(() => setFeatureEnabled(false));
  }, []);

  const applyGraphData = useCallback(
    (
      rawNodes: KnowledgeGraphNode[],
      rawEdges: KnowledgeGraphEdge[],
      source: GraphSource,
      nextSeedIds: Set<string>,
    ) => {
      const focused = buildFocusedGraph(
        rawNodes,
        rawEdges,
        focusTerms,
        maxNodes,
        focusNodeId ?? undefined,
      );

      if (!focused.nodes.length) {
        setEmpty(true);
        setError(null);
        setGraphSource(source);
        setLoading(false);
        return;
      }

      const simNodes = createInitialLayout(focused.nodes).map((node) => ({
        ...node,
        focused: nextSeedIds.has(node.id),
      }));

      setEdges(focused.edges);
      setNodes(simNodes);
      setSeedIds(nextSeedIds);
      setGraphSource(source);
      setEmpty(false);
      setError(null);
      setLoading(false);
      setGraphEpoch((epoch) => epoch + 1);

      const autoSelect =
        (focusNodeId ? simNodes.find((node) => node.id === focusNodeId) : undefined)
        ?? simNodes.find((node) => node.focused)
        ?? null;
      setSelected(autoSelect);
    },
    [focusNodeId, focusTerms, maxNodes],
  );

  useEffect(() => {
    let cancelled = false;

    async function loadGraph() {
      setLoading(true);
      setError(null);

      const fallback = () => {
        const treeGraph = buildContentTreeGraph(contentTree);
        if (cancelled) return;
        if (!treeGraph.nodes.length) {
          setEmpty(true);
          setError(null);
          setGraphSource(null);
          setLoading(false);
          return;
        }
        applyGraphData(
          treeGraph.nodes,
          treeGraph.edges,
          "content-tree",
          buildFocusedGraph(
            treeGraph.nodes,
            treeGraph.edges,
            focusTerms,
            maxNodes,
            focusNodeId ?? undefined,
          ).seedIds,
        );
      };

      if (featureEnabled === true) {
        try {
          const data = await getKnowledgeGraph(courseId);
          if (cancelled) return;
          if ((data.nodes ?? []).length > 0) {
            applyGraphData(
              data.nodes ?? [],
              data.edges ?? [],
              "loom",
              buildFocusedGraph(
                data.nodes ?? [],
                data.edges ?? [],
                focusTerms,
                maxNodes,
                focusNodeId ?? undefined,
              ).seedIds,
            );
            return;
          }
        } catch (err) {
          if (!cancelled) {
            trackApiFailure("graph", err, {
              endpoint: `/progress/courses/${courseId}/knowledge-graph`,
              courseId,
            });
          }
        }
      }

      fallback();
    }

    if (featureEnabled === null) {
      return;
    }

    void loadGraph();
    return () => {
      cancelled = true;
    };
  }, [
    applyGraphData,
    contentTree,
    courseId,
    featureEnabled,
    focusNodeId,
    focusTermsKey,
    maxNodes,
    reloadTick,
  ]);

  useEffect(() => {
    if (nodes.length === 0) return;

    simulationRef.current?.stop();
    const simNodes = nodes.map((node) => ({ ...node }));
    const simulation = startForceSimulation(simNodes, edges, WIDTH, HEIGHT, (tickNodes) => {
      setNodes(tickNodes.map((node) => ({
        ...node,
        focused: seedIds.has(node.id),
      })));
    });
    simulationRef.current = simulation;

    return () => {
      simulation.stop();
      simulationRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when graph data epoch changes
  }, [graphEpoch]);

  useEffect(() => {
    const svg = svgRef.current;
    const layer = zoomLayerRef.current;
    if (!svg || !layer || nodes.length === 0) return;

    const zoomBehavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.35, 2.8])
      .on("zoom", (event) => {
        select(layer).attr("transform", event.transform.toString());
      });

    select(svg).call(zoomBehavior);
    zoomRef.current = zoomBehavior;

    return () => {
      select(svg).on(".zoom", null);
      zoomRef.current = null;
    };
  }, [graphEpoch, nodes.length]);

  const handleNodePointerDown = useCallback((node: SimNode, event: React.PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const simulation = simulationRef.current;
    const svg = svgRef.current;
    const layer = zoomLayerRef.current;
    if (!simulation || !svg || !layer) return;

    node.fx = node.x;
    node.fy = node.y;
    simulation.alphaTarget(0.25).restart();

    const onMove = (ev: PointerEvent) => {
      const point = svg.createSVGPoint();
      point.x = ev.clientX;
      point.y = ev.clientY;
      const inverse = layer.getScreenCTM()?.inverse();
      if (!inverse) return;
      const local = point.matrixTransform(inverse);
      node.fx = local.x;
      node.fy = local.y;
    };

    const onUp = () => {
      node.fx = null;
      node.fy = null;
      simulation.alphaTarget(0);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  const handleNodeClick = useCallback((node: SimNode) => {
    setSelected((current) => (current?.id === node.id ? null : node));
  }, []);

  if (featureEnabled === null || loading) {
    return (
      <div className="flex h-full items-center justify-center p-8" data-testid="graph-panel">
        <p className="text-sm text-muted-foreground">{t("graph.loading")}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center"
        data-testid="graph-panel"
      >
        <h3 className="text-sm font-medium">{t("graph.loadFailed")}</h3>
        <p className="max-w-xs text-xs text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={() => setReloadTick((value) => value + 1)}>
          {t("graph.retry")}
        </Button>
      </div>
    );
  }

  if (empty) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center p-8 text-center"
        data-testid="graph-panel"
      >
        <h3 className="mb-1 text-sm font-medium">{t("course.graph")}</h3>
        <p className="max-w-sm text-xs text-muted-foreground">{t("graph.emptyHint")}</p>
      </div>
    );
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const chapterLinkId = selected?.contentNodeId ?? selected?.id;
  const selectedId = selected?.id ?? null;

  return (
    <div
      role="region"
      aria-label={t("graph.ariaLabel")}
      className="flex h-full flex-col overflow-hidden rounded-2xl border border-border/60 bg-card"
      data-testid="graph-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{t("course.graph")}</h2>
          {focusLabel ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {tf("graph.focusContext", { title: focusLabel })}
            </p>
          ) : null}
          <p className="mt-1 text-xs text-muted-foreground">
            {graphSource === "loom" ? t("graph.sourceLoom") : t("graph.sourceContentTree")}
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground/80">{t("graph.interactionHint")}</p>
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-chart-3" />
            {t("graph.legend.mastered")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-chart-2" />
            {t("graph.legend.reviewed")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-chart-4" />
            {t("graph.legend.inProgress")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-muted-foreground/40" />
            {t("graph.legend.notStarted")}
          </span>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 bg-[radial-gradient(circle_at_center,hsl(var(--muted)/0.35),hsl(var(--background))_70%)]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="h-full w-full min-h-[320px] touch-none"
          role="img"
          aria-label={t("graph.visualizationAriaLabel")}
        >
          <defs>
            <pattern
              id={patternId}
              width="22"
              height="22"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="1.5" cy="1.5" r="1" className="fill-muted-foreground/20" />
            </pattern>
            <filter id={`${patternId}-glow`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect width={WIDTH} height={HEIGHT} fill={`url(#${patternId})`} />

          <g ref={zoomLayerRef}>
            <g aria-hidden="true">
              {edges.map((edge) => {
                const source = nodeById.get(edge.source);
                const target = nodeById.get(edge.target);
                if (!source || !target) return null;
                const highlighted = isEdgeHighlighted(edge, selectedId, seedIds);
                const style = linkStrokeStyle(edge.type, highlighted);
                return (
                  <line
                    key={`${edge.source}-${edge.target}-${edge.type}`}
                    x1={source.x}
                    y1={source.y}
                    x2={target.x}
                    y2={target.y}
                    stroke={highlighted ? "hsl(var(--primary))" : "hsl(var(--muted-foreground))"}
                    strokeWidth={style.strokeWidth}
                    strokeOpacity={style.opacity}
                    strokeDasharray={style.dash}
                    strokeLinecap="round"
                  />
                );
              })}
            </g>

            {nodes.map((node) => {
              const radius = Math.max(node.type === "module" ? 14 : 8, node.size ?? 12);
              const isSelected = selected?.id === node.id;
              const isFocused = Boolean(node.focused);
              const label = node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label;

              return (
                <g
                  key={node.id}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(event) => handleNodePointerDown(node, event)}
                  onClick={() => handleNodeClick(node)}
                >
                  {(isSelected || isFocused) ? (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius + 6}
                      fill="none"
                      stroke={isSelected ? "hsl(var(--primary))" : "hsl(var(--ring))"}
                      strokeWidth={2}
                      opacity={0.85}
                    />
                  ) : null}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={radius}
                    fill={nodeFill(node, isSelected, isFocused)}
                    stroke="hsl(var(--background))"
                    strokeWidth={2}
                    filter={isSelected ? `url(#${patternId}-glow)` : undefined}
                  />
                  <text
                    x={node.x}
                    y={node.y + radius + 13}
                    textAnchor="middle"
                    fontSize={node.type === "module" ? 11 : 10}
                    fontWeight={node.type === "module" ? 600 : 400}
                    fill="hsl(var(--foreground))"
                    paintOrder="stroke"
                    stroke="hsl(var(--background))"
                    strokeWidth={3}
                  >
                    {label}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {selected ? (
          <div className="absolute bottom-4 left-4 max-w-xs rounded-2xl border border-border/60 bg-card/95 p-3.5 shadow-lg backdrop-blur-sm">
            <h4 className="mb-1 text-sm font-semibold">{selected.label}</h4>
            <p className="text-xs text-muted-foreground">
              {graphSource === "loom"
                ? tf("graph.masteryDetail", {
                    mastery: Math.round(selected.mastery * 100),
                    level: selected.level,
                    status: statusLabel(selected.status, t),
                  })
                : selected.type === "module"
                  ? t("graph.moduleNodeHint")
                  : t("graph.chapterNodeHint")}
            </p>
            {chapterLinkId && selected.type !== "module" ? (
              <Button asChild size="sm" variant="outline" className="mt-3 w-full">
                <Link href={`/course/${courseId}/unit/${chapterLinkId}`}>
                  {t("graph.openChapter")}
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-2 text-[11px] text-muted-foreground">
        <span>{tf("graph.nodeCount", { count: nodes.length })}</span>
        <span>{tf("graph.edgeCount", { count: edges.length })}</span>
      </div>
    </div>
  );
}
