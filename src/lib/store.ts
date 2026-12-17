import type { JSONContent } from "@tiptap/core";
import { useSyncExternalStore } from "react";
import type { PageEntry } from "./nav";
import { loadDraftContents, loadDraftPageList } from "./persistence";
import { isPageContent, isPageList } from "./page-checks";
import { scheduleContentSave, schedulePageListSave } from "./draft-cache";
import { replaceMatchingEntry, titleToPath } from "./page-paths";

const EMPTY_CONTENT: JSONContent = {
    type: "doc",
    content: [{ type: "paragraph" }],
};

let pageList: PageEntry[] = [];
let loadPromise: Promise<void> | null = null;
let editedLocally = false;
const contents = new Map<string, JSONContent>();
const listeners = new Set<() => void>();

function notePageListEdited(): void {
    editedLocally = true;
    schedulePageListSave({ manifest: pageList });
}

function hasLocalEdits(): boolean {
    return editedLocally;
}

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

function getPageList(): PageEntry[] {
    return pageList;
}

function useAllPages(): { pageList: PageEntry[]; hasLocalEdits: boolean } {
    const currentPageList = useSyncExternalStore(subscribe, getPageList);
    const localEdits = useSyncExternalStore(subscribe, hasLocalEdits);
    return { pageList: currentPageList, hasLocalEdits: localEdits };
}

function setPageList(entries: PageEntry[]): void {
    pageList = entries;
    notePageListEdited();
    notify();
}

function resolvePagePath(path: string): string {
    return pageList.find((entry) => entry.path === path)?.slug ?? path;
}

function pageHref(pageId: string): string {
    if (pageId === "home") {
        return "/";
    }
    const path = pageList.find((entry) => entry.slug === pageId)?.path ?? pageId;
    return `/${path}`;
}

function titlePathTaken(path: string, pageId: string): boolean {
    if (path === "home" || (path !== pageId && contents.has(path))) {
        return true;
    }
    return pageList.some((entry) => entry.slug !== pageId && (entry.slug === path || entry.path === path));
}

function titlePath(title: string, pageId: string, previous?: string): string | undefined {
    const base = titleToPath(title);
    if (!base || pageId === "home") {
        return previous;
    }
    let path = base;
    let suffix = 1;
    while (titlePathTaken(path, pageId)) {
        suffix += 1;
        path = `${base}-${suffix}`;
    }
    return path;
}

function getTitle(pageId: string): string {
    return pageList.find((entry) => entry.slug === pageId)?.title ?? pageId;
}

function getContent(pageId: string): JSONContent | undefined {
    return contents.get(pageId);
}

function setContent(pageId: string, content: JSONContent): void {
    contents.set(pageId, content);
    scheduleContentSave(pageId, content);
    if (!editedLocally) {
        editedLocally = true;
        notify();
    }
}

function hasContent(pageId: string): boolean {
    return contents.has(pageId);
}

function setTitle(pageId: string, title: string): void {
    const entry = pageList.find((item) => item.slug === pageId);
    if (!entry) {
        pageList = [...pageList, { slug: pageId, title, parent: null }];
        notePageListEdited();
        notify();
        return;
    }
    const updated = { ...entry, title, path: titlePath(title, pageId, entry.path) };
    pageList = pageList.map((item) => replaceMatchingEntry(item, updated));
    notePageListEdited();
    notify();
}

function addPage(parent: string | null): PageEntry {
    const slug = crypto.randomUUID();
    const title = "Untitled";
    const entry: PageEntry = { slug, title, parent, path: titlePath(title, slug) };
    pageList = [...pageList, entry];
    const content = structuredClone(EMPTY_CONTENT);
    contents.set(slug, content);
    scheduleContentSave(slug, content);
    notePageListEdited();
    notify();
    return entry;
}

async function fetchPageList(): Promise<PageEntry[]> {
    const response = await fetch("/pages/index.json").catch(() => null);
    if (response === null || !response.ok) {
        return [];
    }
    const data: unknown = await response.json().catch(() => null);
    if (!isPageList(data)) {
        return [];
    }
    return data;
}

async function loadSiteData(): Promise<void> {
    const [savedPageList, savedContents, serverPageList] = await Promise.all([
        loadDraftPageList(),
        loadDraftContents(),
        fetchPageList(),
    ]);
    for (const [slug, content] of savedContents) {
        contents.set(slug, content);
    }
    editedLocally = savedPageList !== null || savedContents.length > 0;
    pageList = savedPageList?.manifest ?? serverPageList;
    notify();
}

const ensureLoaded = (): Promise<void> => (loadPromise ??= loadSiteData());

async function fetchContent(pageId: string): Promise<JSONContent | null> {
    const response = await fetch(`/pages/${pageId}.json`).catch(() => null);
    if (response === null || !response.ok) {
        return null;
    }
    const data: unknown = await response.json().catch(() => null);
    if (!isPageContent(data)) {
        return null;
    }
    return data;
}

async function loadContent(pageId: string): Promise<JSONContent | null> {
    const content = contents.get(pageId) ?? (await fetchContent(pageId));
    if (content !== null) {
        contents.set(pageId, content);
    }
    return content;
}

export {
    subscribe,
    getPageList,
    setPageList,
    getTitle,
    getContent,
    hasLocalEdits,
    setContent,
    setTitle,
    resolvePagePath,
    pageHref,
    hasContent,
    addPage,
    ensureLoaded,
    loadContent,
    useAllPages,
};
export { flushDrafts, clearDraft } from "./draft-cache";
