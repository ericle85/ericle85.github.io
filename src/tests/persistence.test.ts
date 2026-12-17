import { afterEach, expect, test } from "bun:test";
import { type Backend, setBackend } from "../lib/persistence";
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

async function backendSet(data: Map<string, unknown>, key: string, value: unknown): Promise<void> {
    data.set(key, value);
}

async function backendDelete(data: Map<string, unknown>, key: string): Promise<void> {
    data.delete(key);
}

function memoryBackend(): Backend {
    const data = new Map<string, unknown>();
    return {
        get: async (key) => data.get(key) ?? null,
        set: (key, value) => backendSet(data, key, value),
        delete: (key) => backendDelete(data, key),
        keys: async () => [...data.keys()],
    };
}

async function freshStore(): Promise<Store> {
    return (await import(`../lib/store.ts?persist=${Math.random()}`)) as Store;
}

afterEach(() => {
    globalThis.fetch = realFetch;
    setBackend(null);
});

test("reload restores edited docs and manifest from drafts", async () => {
    const backend = memoryBackend();
    setBackend(backend);
    mockFetch({ "/pages/index.json": [{ slug: "home", title: "Home", parent: null }] });
    const first = await freshStore();
    await first.ensureLoaded();
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "draft" }] }] };
    first.setContent("home", doc);
    first.setTitle("home", "Hello");
    const entry = first.addPage("home");
    first.setContent(entry.slug, doc);
    await first.flushDrafts();
    const keys = await backend.keys();

    first.setTitle(entry.slug, "Renamed");
    await first.flushDrafts();

    expect(await backend.keys()).toEqual(keys);

    mockFetch({ "/pages/index.json": [] });
    const second = await freshStore();
    await second.ensureLoaded();

    expect(second.getContent("home")).toEqual(doc);
    expect(second.getTitle("home")).toBe("Hello");
    expect(second.getPageList().map((item) => item.slug)).toEqual(["home", entry.slug]);
    expect(second.getTitle(entry.slug)).toBe("Renamed");
    expect(second.pageHref(entry.slug)).toBe("/renamed");
    expect(second.resolvePagePath("renamed")).toBe(entry.slug);
    expect(second.getContent(entry.slug)).toEqual(doc);
    expect(second.hasLocalEdits()).toBe(true);
});

test("hasLocalEdits turns on after an edit and off when drafts are cleared", async () => {
    const backend = memoryBackend();
    setBackend(backend);
    mockFetch({ "/pages/index.json": [{ slug: "home", title: "Home", parent: null }] });
    const first = await freshStore();
    await first.ensureLoaded();

    expect(first.hasLocalEdits()).toBe(false);

    let notifications = 0;
    first.subscribe(() => {
        notifications += 1;
    });
    first.setContent("home", { type: "doc", content: [] });
    first.setContent("home", { type: "doc", content: [{ type: "paragraph" }] });

    expect(first.hasLocalEdits()).toBe(true);
    expect(notifications).toBe(1);

    await first.flushDrafts();
    await first.clearDraft();
    mockFetch({ "/pages/index.json": [{ slug: "home", title: "Home", parent: null }] });
    const second = await freshStore();
    await second.ensureLoaded();

    expect(second.hasLocalEdits()).toBe(false);
});

test("hydrated draft docs load without a network request", async () => {
    const backend = memoryBackend();
    setBackend(backend);
    mockFetch({ "/pages/index.json": [{ slug: "home", title: "Home", parent: null }] });
    const first = await freshStore();
    await first.ensureLoaded();
    first.setContent("home", { type: "doc", content: [] });
    await first.flushDrafts();

    mockFetch({});
    const second = await freshStore();
    await second.ensureLoaded();

    expect(await second.loadContent("home")).toEqual({ type: "doc", content: [] });
    expect(second.getContent("home")).toEqual({ type: "doc", content: [] });
});

test("clearDraft removes one doc draft or all drafts", async () => {
    const backend = memoryBackend();
    setBackend(backend);
    mockFetch({ "/pages/index.json": [] });
    const first = await freshStore();
    await first.ensureLoaded();
    first.setContent("about", { type: "doc", content: [] });
    first.setTitle("about", "About");
    await first.flushDrafts();

    await first.clearDraft("about");
    mockFetch({ "/pages/index.json": [] });
    const second = await freshStore();
    await second.ensureLoaded();

    expect(second.hasContent("about")).toBe(false);
    expect(second.getTitle("about")).toBe("About");

    await second.clearDraft();
    mockFetch({ "/pages/index.json": [] });
    const third = await freshStore();
    await third.ensureLoaded();

    expect(third.getTitle("about")).toBe("about");
});
