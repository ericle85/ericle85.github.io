import { expect, test } from "bun:test";
import { isPageContent, isPageList } from "../lib/page-checks";

test("isPageList accepts valid page entries and rejects bad ones", () => {
    expect(isPageList([{ slug: "home", title: "Home", parent: null }])).toBe(true);
    expect(isPageList([{ slug: "about", title: "About", parent: "home", path: "about" }])).toBe(true);
    expect(isPageList([{ slug: "home", title: "Home", parent: null, path: 3 }])).toBe(false);
    expect(isPageList([{ slug: "home", parent: null }])).toBe(false);
    expect(isPageList({ slug: "home", title: "Home", parent: null })).toBe(false);
});

test("isPageContent accepts Tiptap docs and rejects other shapes", () => {
    const headingDoc = {
        type: "doc",
        content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Hi" }] }],
    };

    expect(isPageContent({ type: "doc", content: [{ type: "paragraph" }] })).toBe(true);
    expect(isPageContent(headingDoc)).toBe(true);
    expect(isPageContent({ type: "paragraph" })).toBe(false);
    expect(isPageContent({ type: "doc", content: "oops" })).toBe(false);
    expect(isPageContent({ type: "doc", content: [{ type: "text", text: 5 }] })).toBe(false);
    expect(isPageContent(null)).toBe(false);
});
