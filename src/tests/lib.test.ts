import { expect, test } from "bun:test";
import { breadcrumbs } from "../lib/nav";
import { slugFromPathname } from "../lib/router";

test("slugFromPathname maps paths to slugs", () => {
    expect(slugFromPathname("/")).toBe("home");
    expect(slugFromPathname("/about")).toBe("about");
    expect(slugFromPathname("/about/")).toBe("about");
    expect(slugFromPathname("/projects/project-a")).toBe("projects/project-a");
});

test("breadcrumbs walks parent chain", () => {
    const manifest = [
        { slug: "home", title: "Home", parent: null },
        { slug: "projects", title: "Projects", parent: "home" },
        { slug: "project-a", title: "Project A", parent: "projects" },
    ];

    expect(breadcrumbs(manifest, "project-a").map((entry) => entry.title)).toEqual(["Home", "Projects", "Project A"]);
    expect(breadcrumbs(manifest, "home").map((e) => e.title)).toEqual(["Home"]);
});

test("breadcrumbs falls back to slug and survives cycles", () => {
    const manifest = [
        { slug: "home", title: "Home", parent: "home" },
        { slug: "loop-a", title: "A", parent: "loop-b" },
        { slug: "loop-b", title: "B", parent: "loop-a" },
    ];

    expect(breadcrumbs(manifest, "unknown").map((e) => e.title)).toEqual(["unknown"]);
    expect(breadcrumbs(manifest, "home")).toHaveLength(1);
    expect(breadcrumbs(manifest, "loop-a").length).toBeLessThanOrEqual(2);
});
