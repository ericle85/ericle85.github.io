import type { JSONContent } from "@tiptap/core";
import { useSyncExternalStore } from "react";
import type { ManifestEntry } from "./nav";
import { loadDocs, loadMeta } from "./persistence";
import { scheduleDocSave, scheduleMetaSave } from "./draft-cache";
import { retitleEntry, slugify } from "./slugs";

const EMPTY_DOC: JSONContent = {
    type: "doc",
    content: [{ type: "paragraph" }],
};

let manifest: ManifestEntry[] = [];
let loadPromise: Promise<void> | null = null;
let changed = false;
const docs = new Map<string, JSONContent>();
const listeners = new Set<() => void>();

function persistMeta(): void {
    changed = true;
    scheduleMetaSave({ manifest });
}

const hasChanges = (): boolean => changed;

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

function useAllPages(): { pageList: ManifestEntry[]; hasLocalEdits: boolean } {
    const pageList = useSyncExternalStore(subscribe, getManifest);
    const hasLocalEdits = useSyncExternalStore(subscribe, hasChanges);
    return { pageList, hasLocalEdits };
}

function setManifest(entries: ManifestEntry[]): void {
    manifest = entries;
    persistMeta();
    notify();
}

function resolvePagePath(path: string): string {
    return manifest.find((entry) => entry.path === path)?.slug ?? path;
}

function pageHref(slug: string): string {
    if (slug === "home") {
        return "/";
    }
    const path = manifest.find((entry) => entry.slug === slug)?.path ?? slug;
    return `/${path}`;
}

function titlePathTaken(path: string, slug: string): boolean {
    if (path === "home" || (path !== slug && docs.has(path))) {
        return true;
    }
    return manifest.some((entry) => entry.slug !== slug && (entry.slug === path || entry.path === path));
}

function titlePath(title: string, slug: string, previous?: string): string | undefined {
    const base = slugify(title);
    if (!base || slug === "home") {
        return previous;
    }
    let path = base;
    let suffix = 1;
    while (titlePathTaken(path, slug)) {
        suffix += 1;
        path = `${base}-${suffix}`;
    }
    return path;
}

function getTitle(slug: string): string {
    return manifest.find((entry) => entry.slug === slug)?.title ?? slug;
}

const getDoc = (slug: string): JSONContent | undefined => docs.get(slug);

function setDoc(slug: string, doc: JSONContent): void {
    docs.set(slug, doc);
    scheduleDocSave(slug, doc);
    if (!changed) {
        changed = true;
        notify();
    }
}

const hasDoc = (slug: string): boolean => docs.has(slug);

function setTitle(slug: string, title: string): void {
    const entry = manifest.find((item) => item.slug === slug);
    if (!entry) {
        manifest = [...manifest, { slug, title, parent: null }];
        persistMeta();
        notify();
        return;
    }
    const updated = { ...entry, title, path: titlePath(title, slug, entry.path) };
    manifest = manifest.map((item) => retitleEntry(item, updated));
    persistMeta();
    notify();
}

function addPage(parent: string | null): ManifestEntry {
    const slug = crypto.randomUUID();
    const title = "Untitled";
    const entry: ManifestEntry = { slug, title, parent, path: titlePath(title, slug) };
    manifest = [...manifest, entry];
    const doc = structuredClone(EMPTY_DOC);
    docs.set(slug, doc);
    scheduleDocSave(slug, doc);
    persistMeta();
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

async function hydrate(): Promise<void> {
    const [meta, savedDocs, serverManifest] = await Promise.all([loadMeta(), loadDocs(), fetchManifest()]);
    for (const [slug, doc] of savedDocs) {
        docs.set(slug, doc);
    }
    changed = meta !== null || savedDocs.length > 0;
    manifest = meta?.manifest ?? serverManifest;
    notify();
}

const ensureLoaded = (): Promise<void> => (loadPromise ??= hydrate());

async function fetchDoc(slug: string): Promise<JSONContent | null> {
    const response = await fetch(`/pages/${slug}.json`).catch(() => null);
    if (response === null || !response.ok) {
        return null;
    }
    return await response.json().catch(() => null);
}

async function loadDoc(slug: string): Promise<JSONContent | null> {
    const doc = docs.get(slug) ?? (await fetchDoc(slug));
    if (doc !== null) {
        docs.set(slug, doc);
    }
    return doc;
}

export {
    subscribe,
    getManifest,
    setManifest,
    getTitle,
    getDoc,
    hasChanges,
    setDoc,
    setTitle,
    resolvePagePath,
    pageHref,
    hasDoc,
    addPage,
    ensureLoaded,
    loadDoc,
    useAllPages,
};
export { flushDrafts, clearDraft } from "./draft-cache";
