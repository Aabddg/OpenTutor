import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type Simulation,
} from "d3-force";
import type { KnowledgeGraphEdge, KnowledgeGraphNode } from "@/lib/api";

export const WIDTH = 960;
export const HEIGHT = 640;

export interface SimNode extends KnowledgeGraphNode {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
  /** True when this node matches the current focus filter. */
  focused?: boolean;
}

export function buildFocusedGraph(
  nodes: KnowledgeGraphNode[],
  edges: KnowledgeGraphEdge[],
  focusTerms?: string[],
  maxNodes = 20,
  focusNodeId?: string,
): { nodes: KnowledgeGraphNode[]; edges: KnowledgeGraphEdge[]; seedIds: Set<string> } {
  const normalizedTerms = (focusTerms ?? [])
    .map((term) => term.trim().toLowerCase())
    .filter((term) => term.length >= 2);

  const seedIds = new Set<string>();
  if (focusNodeId && nodes.some((node) => node.id === focusNodeId)) {
    seedIds.add(focusNodeId);
  }
  if (normalizedTerms.length > 0) {
    for (const node of nodes) {
      const label = node.label.toLowerCase();
      if (normalizedTerms.some((term) => label.includes(term))) {
        seedIds.add(node.id);
      }
    }
  }

  if (seedIds.size === 0) {
    return { nodes, edges, seedIds };
  }

  const included = new Set(seedIds);
  for (const edge of edges) {
    if (seedIds.has(edge.source) || seedIds.has(edge.target)) {
      included.add(edge.source);
      included.add(edge.target);
    }
  }

  let focusedNodes = nodes.filter((node) => included.has(node.id));
  let focusedEdges = edges.filter(
    (edge) => included.has(edge.source) && included.has(edge.target),
  );

  if (focusedNodes.length > maxNodes) {
    const prioritized = [...focusedNodes].sort((a, b) => {
      const aSeed = seedIds.has(a.id) ? 0 : 1;
      const bSeed = seedIds.has(b.id) ? 0 : 1;
      if (aSeed !== bSeed) return aSeed - bSeed;
      return a.mastery - b.mastery;
    });
    focusedNodes = prioritized.slice(0, maxNodes);
    const allowed = new Set(focusedNodes.map((node) => node.id));
    focusedEdges = focusedEdges.filter(
      (edge) => allowed.has(edge.source) && allowed.has(edge.target),
    );
  }

  return { nodes: focusedNodes, edges: focusedEdges, seedIds };
}

export function createInitialLayout(
  nodes: KnowledgeGraphNode[],
  width = WIDTH,
  height = HEIGHT,
): SimNode[] {
  const cx = width / 2;
  const cy = height / 2;
  return nodes.map((node, index) => {
    const angle = (2 * Math.PI * index) / Math.max(nodes.length, 1);
    const spread = Math.min(width, height) * (0.12 + Math.random() * 0.18);
    return {
      ...node,
      x: cx + Math.cos(angle) * spread,
      y: cy + Math.sin(angle) * spread,
      vx: 0,
      vy: 0,
    };
  });
}

export function startForceSimulation(
  nodes: SimNode[],
  edges: KnowledgeGraphEdge[],
  width = WIDTH,
  height = HEIGHT,
  onTick: (nodes: SimNode[]) => void,
): Simulation<SimNode, undefined> {
  const simulation = forceSimulation(nodes)
    .force(
      "link",
      forceLink<SimNode, KnowledgeGraphEdge>(edges)
        .id((node) => node.id)
        .distance((link) => {
          if (link.type === "hierarchy") return 72;
          if (link.type === "prerequisite") return 120;
          if (link.type === "sequence") return 96;
          return 88;
        })
        .strength((link) => {
          if (link.type === "hierarchy") return 0.85;
          if (link.type === "sequence") return 0.4;
          return 0.55;
        }),
    )
    .force(
      "charge",
      forceManyBody<SimNode>()
        .strength((node) => (node.type === "module" ? -520 : -220))
        .distanceMax(480),
    )
    .force("center", forceCenter(width / 2, height / 2).strength(0.06))
    .force(
      "collide",
      forceCollide<SimNode>().radius((node) => (node.size ?? 12) + 12),
    )
    .alpha(1)
    .alphaDecay(0.025)
    .velocityDecay(0.35)
    .on("tick", () => {
      onTick(nodes.map((node) => ({ ...node })));
    });

  return simulation;
}

export function linkStrokeStyle(
  type: string,
  highlighted: boolean,
): { strokeWidth: number; opacity: number; dash?: string } {
  switch (type) {
    case "hierarchy":
      return { strokeWidth: highlighted ? 2 : 1.4, opacity: highlighted ? 0.9 : 0.55 };
    case "prerequisite":
      return { strokeWidth: highlighted ? 2.2 : 1.6, opacity: highlighted ? 0.95 : 0.7 };
    case "sequence":
      return {
        strokeWidth: highlighted ? 1.4 : 1,
        opacity: highlighted ? 0.55 : 0.32,
        dash: "5 4",
      };
    default:
      return { strokeWidth: 1.2, opacity: highlighted ? 0.65 : 0.4 };
  }
}
