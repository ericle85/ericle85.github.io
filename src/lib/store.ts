import type { JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "./nav";

const EMPTY_DOC: JSONContent = {
    type: "doc",
    content: [{ type: "paragraph" }],
};

let manifest: ManifestEntry[] = [];
let loadPromise: Promise<void> | null = null;
let untitledCount = 0;
const docs = new Map<string, JSONContent>();
const listeners = new Set<() => void>();

function notify(): void {
    for (const listener of listeners) {
        listener();
    }
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function getManifest(): ManifestEntry[] {
    return manifest;
}

function setManifest(entries: ManifestEntry[]): void {
    manifest = entries;
    notify();
}

function getTitle(slug: string): string {
    return manifest.find((entry) => entry.slug === slug)?.title ?? slug;
}

function getDoc(slug: string): JSONContent | undefined {
    return docs.get(slug);
}

function setDoc(slug: string, doc: JSONContent): void {
    docs.set(slug, doc);
}

function renameEntry(entry: ManifestEntry, slug: string, title: string): ManifestEntry {
    if (entry.slug === slug) {
        return { ...entry, title };
    }
    return entry;
}

function setTitle(slug: string, title: string): void {
    if (manifest.some((entry) => entry.slug === slug)) {
        manifest = manifest.map((entry) => renameEntry(entry, slug, title));
        notify();
        return;
    }
    manifest = [...manifest, { slug, title, parent: null }];
    notify();
}

function hasDoc(slug: string): boolean {
    return docs.has(slug);
}

function isTakenSlug(slug: string): boolean {
    return docs.has(slug) || manifest.some((entry) => entry.slug === slug);
}

function nextUntitledSlug(): string {
    do {
        untitledCount += 1;
    } while (isTakenSlug(`untitled-${untitledCount}`));
    return `untitled-${untitledCount}`;
}

function addPage(parent: string | null): ManifestEntry {
    const slug = nextUntitledSlug();
    const entry: ManifestEntry = { slug, title: "Untitled", parent };
    manifest = [...manifest, entry];
    docs.set(slug, structuredClone(EMPTY_DOC));
    notify();
    return entry;
}

async function fetchManifest(): Promise<ManifestEntry[]> {
    const response = await fetch("/pages/index.json").catch(() => null);
    if (response === null || !response.ok) {
        return [];
    }
    return (await response.json().catch(() => null)) ?? [];
}

async function loadManifest(): Promise<void> {
    manifest = await fetchManifest();
    notify();
}

function ensureLoaded(): Promise<void> {
    if (!loadPromise) {
        loadPromise = loadManifest();
    }
    return loadPromise;
}

async function fetchDoc(slug: string): Promise<JSONContent | null> {
    const response = await fetch(`/pages/${slug}.json`).catch(() => null);
    if (response === null || !response.ok) {
        return null;
    }
    return await response.json().catch(() => null);
}

async function loadDoc(slug: string): Promise<boolean> {
    if (docs.has(slug)) {
        return true;
    }
    const doc = await fetchDoc(slug);
    if (doc === null) {
        return false;
    }
    docs.set(slug, doc);
    return true;
}

export {
    subscribe,
    getManifest,
    setManifest,
    getTitle,
    getDoc,
    setDoc,
    setTitle,
    hasDoc,
    addPage,
    ensureLoaded,
    loadDoc,
};
