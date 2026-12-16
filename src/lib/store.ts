import type { JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "./nav";
import { type DraftMeta, loadDocs, loadMeta } from "./persistence";
import { clearDraft as clearDocDraft, forgetPendingDoc, scheduleDocSave, scheduleMetaSave } from "./draft-cache";
import { renameEntry, replaceSubpageSlug, resolveSlugIn, retitleEntry, slugify } from "./slugs";

const EMPTY_DOC: JSONContent = {
    type: "doc",
    content: [{ type: "paragraph" }],
};

interface SlugRename {
    from: string;
    to: string;
}

let manifest: ManifestEntry[] = [];
let loadPromise: Promise<void> | null = null;
let untitledCount = 0;
let changed = false;
const docs = new Map<string, JSONContent>();
const listeners = new Set<() => void>();
const autoSlugs = new Set<string>();
const slugAliases = new Map<string, string>();

function draftMeta(): DraftMeta {
    return {
        manifest,
        autoSlugs: [...autoSlugs],
        slugAliases: [...slugAliases],
        untitledCount,
    };
}

function persistMeta(): void {
    changed = true;
    scheduleMetaSave(draftMeta());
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

function setManifest(entries: ManifestEntry[]): void {
    manifest = entries;
    persistMeta();
    notify();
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

function resolveSlug(slug: string): string {
    return resolveSlugIn(slugAliases, slug);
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

const hasDoc = (slug: string): boolean => docs.has(slug);

function updateDocIfChanged(key: string, value: JSONContent, rename: SlugRename): void {
    const next = replaceSubpageSlug(value, rename.from, rename.to);
    if (next === value) {
        return;
    }
    docs.set(key, next);
    scheduleDocSave(key, next);
}

function applySlugToDocs(rename: SlugRename): void {
    for (const [key, value] of docs) {
        updateDocIfChanged(key, value, rename);
    }
}

function moveDocDraft(moved: JSONContent | undefined, slug: string, target: string): void {
    if (!moved) {
        return;
    }
    forgetPendingDoc(slug);
    scheduleDocSave(target, moved);
    clearDocDraft(slug);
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
    const moved = docs.get(slug);
    moveDocDraft(moved, slug, target);
    if (moved) {
        docs.set(target, moved);
        docs.delete(slug);
    }
    const rename = { from: slug, to: target };
    applySlugToDocs(rename);
    autoSlugs.delete(slug);
    autoSlugs.add(target);
    slugAliases.set(slug, target);
    persistMeta();
    return target;
}

function setTitle(slug: string, title: string): void {
    if (!manifest.some((entry) => entry.slug === slug)) {
        manifest = [...manifest, { slug, title, parent: null }];
        persistMeta();
        notify();
        return;
    }
    manifest = manifest.map((entry) => retitleEntry(entry, slug, title));
    persistMeta();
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
    const doc = structuredClone(EMPTY_DOC);
    docs.set(slug, doc);
    scheduleDocSave(slug, doc);
    autoSlugs.add(slug);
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

function applyDraftMeta(meta: DraftMeta): void {
    const { manifest: entries, autoSlugs: draftAutoSlugs, slugAliases: draftAliases, untitledCount: count } = meta;
    manifest = entries;
    autoSlugs.clear();
    for (const slug of draftAutoSlugs) {
        autoSlugs.add(slug);
    }
    slugAliases.clear();
    for (const [from, to] of draftAliases) {
        slugAliases.set(from, to);
    }
    untitledCount = count;
}

async function hydrate(): Promise<void> {
    const [meta, savedDocs, serverManifest] = await Promise.all([loadMeta(), loadDocs(), fetchManifest()]);
    for (const [slug, doc] of savedDocs) {
        docs.set(slug, doc);
    }
    changed = meta !== null || savedDocs.length > 0;
    if (meta === null) {
        manifest = serverManifest;
    } else {
        applyDraftMeta(meta);
    }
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
    hasChanges,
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
export { flushDrafts, clearDraft } from "./draft-cache";
