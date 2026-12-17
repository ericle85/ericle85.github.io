import type { JSONContent } from "@tiptap/core";
import {
    type DraftMeta,
    clearDraftStorage,
    deleteDraftContent,
    persistenceAvailable,
    saveDraftContent,
    saveDraftPageList,
} from "./persistence";

const pendingContents = new Map<string, JSONContent>();
let pendingPageList: DraftMeta | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

async function flushDrafts(): Promise<void> {
    if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
    }
    const pageListDraft = pendingPageList;
    const contentsToSave = [...pendingContents];
    pendingPageList = null;
    pendingContents.clear();
    if (pageListDraft !== null) {
        await saveDraftPageList(pageListDraft);
    }
    await Promise.all(contentsToSave.map(([pageId, content]) => saveDraftContent(pageId, content)));
}

function scheduleFlush(): void {
    if (flushTimer !== null || !persistenceAvailable()) {
        return;
    }
    flushTimer = setTimeout(() => {
        flushTimer = null;
        flushDrafts();
    }, 250);
}

function scheduleContentSave(pageId: string, content: JSONContent): void {
    pendingContents.set(pageId, content);
    scheduleFlush();
}

function schedulePageListSave(meta: DraftMeta): void {
    pendingPageList = meta;
    scheduleFlush();
}

async function clearDraft(pageId: string | null = null): Promise<void> {
    if (pageId === null) {
        pendingContents.clear();
        pendingPageList = null;
        await clearDraftStorage();
        return;
    }
    pendingContents.delete(pageId);
    await deleteDraftContent(pageId);
}

export { flushDrafts, scheduleContentSave, schedulePageListSave, clearDraft };
