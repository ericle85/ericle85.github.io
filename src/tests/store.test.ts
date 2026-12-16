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

    expect(store.getManifest()).toEqual([{ slug: "home", title: "Home", parent: null }]);
    expect(store.getTitle("home")).toBe("Home");
    expect(store.getTitle("missing")).toBe("missing");
});

test("addPage creates unique slugs with an empty doc", async () => {
    mockFetch({ "/pages/index.json": [] });
    const store = await freshStore();
    await store.ensureLoaded();
    const first = store.addPage("home");
    const second = store.addPage(null);

    expect(first.slug).toBe("untitled-1");
    expect(second.slug).toBe("untitled-2");
    expect(first.parent).toBe("home");
    expect(store.getTitle(first.slug)).toBe("Untitled");
    expect(store.getDoc(first.slug)).toEqual({
        type: "doc",
        content: [{ type: "paragraph" }],
    });
    expect(store.getManifest()).toHaveLength(2);
});

test("setDoc and getDoc round-trip", async () => {
    mockFetch({ "/pages/index.json": [] });
    const store = await freshStore();
    await store.ensureLoaded();
    const doc = {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }],
    };
    store.setDoc("about", doc);

    expect(store.hasDoc("about")).toBe(true);
    expect(store.getDoc("about")).toEqual(doc);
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
    expect(store.getManifest()).toEqual([{ slug: "home", title: "Eric", parent: null }]);
    expect(notifications).toBe(1);
});

test("setTitle adds a manifest entry for unknown slugs", async () => {
    mockFetch({ "/pages/index.json": [] });
    const store = await freshStore();
    await store.ensureLoaded();
    store.setTitle("about", "About");

    expect(store.getManifest()).toEqual([{ slug: "about", title: "About", parent: null }]);
    expect(store.getTitle("about")).toBe("About");
});

test("loadDoc fetches and caches, false on 404", async () => {
    mockFetch({
        "/pages/index.json": [],
        "/pages/about.json": { type: "doc", content: [] },
    });
    const store = await freshStore();
    await store.ensureLoaded();

    expect(await store.loadDoc("about")).toBe(true);
    expect(store.getDoc("about")).toEqual({ type: "doc", content: [] });
    expect(await store.loadDoc("ghost")).toBe(false);
    expect(store.hasDoc("ghost")).toBe(false);
});
