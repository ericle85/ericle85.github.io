import { afterEach, expect, test } from "bun:test";
import type * as storeModule from "../lib/store";

type Store = typeof storeModule;

const realFetch = globalThis.fetch;

function routeResponse(key: string, routes: Record<string, unknown>): Response {
    if (!(key in routes)) {
        return new Response(null, { status: 404 });
    }
    return Response.json(routes[key], { status: 200 });
}

function mockFetch(routes: Record<string, unknown>): void {
    globalThis.fetch = (async (input: RequestInfo | URL) => routeResponse(String(input), routes)) as typeof fetch;
}

async function freshStore(): Promise<Store> {
    return (await import(`../lib/store.ts?test=${Math.random()}`)) as Store;
}

afterEach(() => {
    globalThis.fetch = realFetch;
});

test("ensureLoaded fetches the manifest", async () => {
    mockFetch({
        "/pages/index.json": [{ slug: "home", title: "Home", parent: null }],
    });
    const store = await freshStore();
    await store.ensureLoaded();

    expect(store.getPageList()).toEqual([{ slug: "home", title: "Home", parent: null }]);
    expect(store.getTitle("home")).toBe("Home");
    expect(store.getTitle("missing")).toBe("missing");
});

test("addPage creates unique slugs with an empty doc", async () => {
    mockFetch({ "/pages/index.json": [] });
    const store = await freshStore();
    await store.ensureLoaded();
    const first = store.addPage("home");
    const second = store.addPage(null);

    expect(first.slug).not.toBe(second.slug);
    expect(store.pageHref(first.slug)).toBe("/untitled");
    expect(store.pageHref(second.slug)).toBe("/untitled-2");
    expect(first.parent).toBe("home");
    expect(store.getTitle(first.slug)).toBe("Untitled");
    expect(store.getContent(first.slug)).toEqual({
        type: "doc",
        content: [{ type: "paragraph" }],
    });
    expect(store.getPageList()).toHaveLength(2);
});

test("setContent and getContent round-trip", async () => {
    mockFetch({ "/pages/index.json": [] });
    const store = await freshStore();
    await store.ensureLoaded();
    const doc = {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }],
    };
    store.setContent("about", doc);

    expect(store.hasContent("about")).toBe(true);
    expect(store.getContent("about")).toEqual(doc);
});

test("setTitle updates the manifest entry and notifies", async () => {
    mockFetch({
        "/pages/index.json": [{ slug: "home", title: "Home", parent: null }],
    });
    const store = await freshStore();
    await store.ensureLoaded();
    let notifications = 0;
    store.subscribe(() => {
        notifications += 1;
    });
    store.setTitle("home", "Eric");

    expect(store.getTitle("home")).toBe("Eric");
    expect(store.getPageList()).toEqual([{ slug: "home", title: "Eric", parent: null }]);
    expect(notifications).toBe(1);
});

test("setTitle adds a manifest entry for unknown slugs", async () => {
    mockFetch({ "/pages/index.json": [] });
    const store = await freshStore();
    await store.ensureLoaded();
    store.setTitle("about", "About");

    expect(store.getPageList()).toEqual([{ slug: "about", title: "About", parent: null }]);
    expect(store.getTitle("about")).toBe("About");
});

test("loadContent fetches and caches, null on 404", async () => {
    mockFetch({
        "/pages/index.json": [],
        "/pages/about.json": { type: "doc", content: [] },
    });
    const store = await freshStore();
    await store.ensureLoaded();

    expect(await store.loadContent("about")).toEqual({ type: "doc", content: [] });
    expect(store.getContent("about")).toEqual({ type: "doc", content: [] });
    expect(await store.loadContent("ghost")).toBeNull();
    expect(store.hasContent("ghost")).toBe(false);
});

test("renaming a page preserves its ID, links, and child pages", async () => {
    mockFetch({ "/pages/index.json": [{ slug: "home", title: "Home", parent: null }] });
    const store = await freshStore();
    await store.ensureLoaded();
    const entry = store.addPage("home");
    const child = store.addPage(entry.slug);
    const link = { type: "subpage", attrs: { slug: entry.slug } };
    store.setContent("home", { type: "doc", content: [link] });

    store.setTitle(entry.slug, "About");

    expect(store.pageHref(entry.slug)).toBe("/about");

    store.setTitle(entry.slug, "About Us");

    expect(store.pageHref(entry.slug)).toBe("/about-us");
    expect(store.resolvePagePath("about-us")).toBe(entry.slug);

    store.setTitle(entry.slug, "Home");

    expect(store.getPageList()).toEqual([
        { slug: "home", title: "Home", parent: null },
        { ...entry, title: "Home", path: "home-2" },
        child,
    ]);
    expect(store.getContent(entry.slug)).toBeDefined();
    expect(store.getContent("home")?.content?.[0]).toEqual(link);
});
