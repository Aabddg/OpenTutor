/**
 * Hierarchy-based back navigation (not browser history).
 *
 * Follows iOS-style "back to parent" and breadcrumb IA: sub-pages return to their
 * logical parent in the site tree, not always the dashboard.
 */

export interface BackTarget {
  href: string;
  labelKey: string;
}

const COURSE_SUBPAGE_PARENT: Record<string, string> = {
  graph: "nav.backToCourse",
  notes: "nav.backToCourse",
  plan: "nav.backToCourse",
  practice: "nav.backToCourse",
  profile: "nav.backToCourse",
  review: "nav.backToCourse",
};

export function resolveBackTarget(
  pathname: string,
  courseId?: string,
  searchParams?: URLSearchParams | null,
): BackTarget {
  const normalized = pathname.replace(/\/+$/, "") || "/";

  if (courseId) {
    const courseRoot = `/course/${courseId}`;
    if (normalized === courseRoot) {
      return { href: "/", labelKey: "nav.backToDashboard" };
    }

    if (normalized.startsWith(`${courseRoot}/`)) {
      const remainder = normalized.slice(courseRoot.length + 1);
      const segment = remainder.split("/")[0] ?? "";

      if (segment === "wrong-answers") {
        return { href: `${courseRoot}/practice`, labelKey: "nav.backToPractice" };
      }

      if (segment === "unit") {
        return { href: courseRoot, labelKey: "nav.backToCourse" };
      }

      if (segment === "practice") {
        const nodeId = searchParams?.get("nodeId");
        if (nodeId) {
          return {
            href: `${courseRoot}/unit/${nodeId}`,
            labelKey: "nav.backToChapter",
          };
        }
        const sessionRaw =
          typeof window !== "undefined"
            ? localStorage.getItem(`opentutor_practice_ctx_${courseId}`)
            : null;
        if (sessionRaw) {
          try {
            const session = JSON.parse(sessionRaw) as { nodeId?: string };
            if (session?.nodeId) {
              return {
                href: `${courseRoot}/unit/${session.nodeId}`,
                labelKey: "nav.backToChapter",
              };
            }
          } catch {
            /* ignore */
          }
        }
      }

      const labelKey = COURSE_SUBPAGE_PARENT[segment] ?? "nav.backToCourse";
      return { href: courseRoot, labelKey };
    }
  }

  return { href: "/", labelKey: "nav.backToDashboard" };
}
