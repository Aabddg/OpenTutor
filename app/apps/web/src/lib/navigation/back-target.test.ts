import { describe, it, expect } from "vitest";
import { resolveBackTarget } from "./back-target";

describe("resolveBackTarget", () => {
  const courseId = "abc-123";
  const root = `/course/${courseId}`;

  it("returns dashboard from course home", () => {
    expect(resolveBackTarget(root, courseId)).toEqual({
      href: "/",
      labelKey: "nav.backToDashboard",
    });
  });

  it("returns course home from graph page", () => {
    expect(resolveBackTarget(`${root}/graph`, courseId)).toEqual({
      href: root,
      labelKey: "nav.backToCourse",
    });
  });

  it("returns practice from wrong-answers page", () => {
    expect(resolveBackTarget(`${root}/wrong-answers`, courseId)).toEqual({
      href: `${root}/practice`,
      labelKey: "nav.backToPractice",
    });
  });

  it("returns course home from unit page", () => {
    expect(resolveBackTarget(`${root}/unit/node-1`, courseId)).toEqual({
      href: root,
      labelKey: "nav.backToCourse",
    });
  });

  it("returns chapter from practice when nodeId is present", () => {
    const params = new URLSearchParams({ nodeId: "chapter-1" });
    expect(resolveBackTarget(`${root}/practice`, courseId, params)).toEqual({
      href: `${root}/unit/chapter-1`,
      labelKey: "nav.backToChapter",
    });
  });

  it("returns dashboard from settings", () => {
    expect(resolveBackTarget("/settings")).toEqual({
      href: "/",
      labelKey: "nav.backToDashboard",
    });
  });
});
