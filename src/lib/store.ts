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
const autoSlugs = new Set<string>();
const slugAliases = new Map<string, string>();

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

function slugify(title: string): string {
    return title
        .trim()
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/gu, "-")
        .replaceAll(/^-+|-+$/gu, "");
}

function resolveSlug(slug: string): string {
    let current = slug;
    while (slugAliases.has(current)) {
        current = slugAliases.get(current)!;
    }
    return current;
}

function wasRenamed(from: string, to: string): boolean {
    return from !== to && resolveSlug(from) === to;
}

function isTakenSlug(slug: string): boolean {
    return docs.has(slug) || manifest.some((entry) => entry.slug === slug);
}

function uniqueSlugFor(base: string, current: string): string {
    if (base === current) {
        return current;
    }
    let candidate = base;
    let suffix = 1;
    while (isTakenSlug(candidate) && candidate !== current) {
        suffix += 1;
        candidate = `${base}-${suffix}`;
    }
    return candidate;
}

function hasDoc(slug: string): boolean {
    return docs.has(slug);
}

function replaceSubpageSlug(node: JSONContent, from: string, to: string): JSONContent {
    if (node.type === "subpage" && node.attrs?.slug === from) {
        return { ...node, attrs: { ...node.attrs, slug: to } };
    }
    if (!node.content) {
        return node;
    }
    return { ...node, content: node.content.map((child) => replaceSubpageSlug(child, from, to)) };
}

function renameEntry(entry: ManifestEntry, from: string, to: string): ManifestEntry {
    if (entry.slug === from) {
        return { ...entry, slug: to };
    }
    if (entry.parent === from) {
        return { ...entry, parent: to };
    }
    return entry;
}

function retitleEntry(entry: ManifestEntry, slug: string, title: string): ManifestEntry {
    if (entry.slug !== slug) {
        return entry;
    }
    return { ...entry, title };
}

function renamePage(slug: string, title: string): string {
    const base = slugify(title);
    if (!base || title === "Untitled") {
        return slug;
    }
    const target = uniqueSlugFor(base, slug);
    if (target === slug) {
        return slug;
    }
    manifest = manifest.map((entry) => renameEntry(entry, slug, target));
    if (hasDoc(slug)) {
        docs.set(target, docs.get(slug)!);
        docs.delete(slug);
    }
    for (const [key, value] of docs) {
        docs.set(key, replaceSubpageSlug(value, slug, target));
    }
    autoSlugs.delete(slug);
    autoSlugs.add(target);
    slugAliases.set(slug, target);
    return target;
}

function setTitle(slug: string, title: string): void {
    if (!manifest.some((entry) => entry.slug === slug)) {
        manifest = [...manifest, { slug, title, parent: null }];
        notify();
        return;
    }
    manifest = manifest.map((entry) => retitleEntry(entry, slug, title));
    notify();
}

function previewSlug(slug: string): string {
    const resolved = resolveSlug(slug);
    if (!autoSlugs.has(resolved)) {
        return resolved;
    }
    const entry = manifest.find((item) => item.slug === resolved);
    if (!entry) {
        return resolved;
    }
    const base = slugify(entry.title);
    if (!base || entry.title === "Untitled") {
        return resolved;
    }
    return uniqueSlugFor(base, resolved);
}

function flushAutoSlug(slug: string): string {
    const resolved = resolveSlug(slug);
    if (!autoSlugs.has(resolved)) {
        return resolved;
    }
    const entry = manifest.find((item) => item.slug === resolved);
    if (!entry) {
        return resolved;
    }
    const target = renamePage(resolved, entry.title);
    if (target !== resolved) {
        notify();
    }
    return target;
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
    autoSlugs.add(slug);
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
    flushAutoSlug,
    previewSlug,
    resolveSlug,
    wasRenamed,
    hasDoc,
    addPage,
    ensureLoaded,
    loadDoc,
};
