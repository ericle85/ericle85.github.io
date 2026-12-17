import type { JSONContent } from "@tiptap/core";
import { useSyncExternalStore } from "react";
import { scheduleContentSave, schedulePageListSave } from "./draft-cache";
import type { PageEntry } from "./nav";
import { fetchPageContent, fetchPageList } from "./page-fetch";
import { nextTitlePath, pageHref as pageHrefFor, pageTitle, resolvePagePath as resolvePagePathIn } from "./page-index";
import { replaceMatchingEntry } from "./page-paths";
import { loadDraftContents, loadDraftPageList, type DraftMeta } from "./persistence";

const EMPTY_CONTENT: JSONContent = {
    type: "doc",
    content: [{ type: "paragraph" }],
};

let pageList: PageEntry[] = [];
let loadPromise: Promise<void> | null = null;
let editedLocally = false;
const contents = new Map<string, JSONContent>();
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

function hasLocalEdits(): boolean {
    return editedLocally;
}

function getPageList(): PageEntry[] {
    return pageList;
}

function useAllPages(): { pageList: PageEntry[]; hasLocalEdits: boolean } {
    const currentPageList = useSyncExternalStore(subscribe, getPageList);
    const localEdits = useSyncExternalStore(subscribe, hasLocalEdits);
    return { pageList: currentPageList, hasLocalEdits: localEdits };
}

function commitPageList(entries: PageEntry[]): void {
    pageList = entries;
    editedLocally = true;
    schedulePageListSave({ manifest: pageList });
    notify();
}

function markEdited(): void {
    if (editedLocally) {
        return;
    }
    editedLocally = true;
    notify();
}

function setPageList(entries: PageEntry[]): void {
    commitPageList(entries);
}

function resolvePagePath(path: string): string {
    return resolvePagePathIn(pageList, path);
}

function pageHref(pageId: string): string {
    return pageHrefFor(pageList, pageId);
}

function titlePath(title: string, pageId: string, previous?: string): string | undefined {
    return nextTitlePath({ pageList, contents, title, pageId, previous });
}

function getTitle(pageId: string): string {
    return pageTitle(pageList, pageId);
}

function getContent(pageId: string): JSONContent | undefined {
    return contents.get(pageId);
}

function setContent(pageId: string, content: JSONContent): void {
    contents.set(pageId, content);
    scheduleContentSave(pageId, content);
    markEdited();
}

function hasContent(pageId: string): boolean {
    return contents.has(pageId);
}

function setTitle(pageId: string, title: string): void {
    const entry = pageList.find((item) => item.slug === pageId);
    if (!entry) {
        commitPageList([...pageList, { slug: pageId, title, parent: null }]);
        return;
    }
    const updated = { ...entry, title, path: titlePath(title, pageId, entry.path) };
    commitPageList(pageList.map((item) => replaceMatchingEntry(item, updated)));
}

function addPage(parent: string | null): PageEntry {
    const slug = crypto.randomUUID();
    const title = "Untitled";
    const entry: PageEntry = { slug, title, parent, path: titlePath(title, slug) };
    const content = structuredClone(EMPTY_CONTENT);
    contents.set(slug, content);
    scheduleContentSave(slug, content);
    commitPageList([...pageList, entry]);
    return entry;
}

function applyLoadedSite(
    savedPageList: DraftMeta | null,
    savedContents: [string, JSONContent][],
    serverPageList: PageEntry[],
): void {
    for (const [slug, content] of savedContents) {
        contents.set(slug, content);
    }
    editedLocally = savedPageList !== null || savedContents.length > 0;
    pageList = savedPageList?.manifest ?? serverPageList;
    notify();
}

async function loadSiteData(): Promise<void> {
    const [savedPageList, savedContents, serverPageList] = await Promise.all([
        loadDraftPageList(),
        loadDraftContents(),
        fetchPageList(),
    ]);
    applyLoadedSite(savedPageList, savedContents, serverPageList);
}

const ensureLoaded = (): Promise<void> => (loadPromise ??= loadSiteData());

async function loadContent(pageId: string): Promise<JSONContent | null> {
    const content = contents.get(pageId) ?? (await fetchPageContent(pageId));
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
