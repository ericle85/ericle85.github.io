import type { JSONContent } from "@tiptap/core";
import { type DraftMeta, clearAll, deleteDoc, persistenceAvailable, saveDoc, saveMeta } from "./persistence";

const pendingDocs = new Map<string, JSONContent>();
let pendingMeta: DraftMeta | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

async function flushDrafts(): Promise<void> {
    if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
    }
    const meta = pendingMeta;
    const docsToSave = [...pendingDocs];
    pendingMeta = null;
    pendingDocs.clear();
    if (meta !== null) {
        await saveMeta(meta);
    }
    await Promise.all(docsToSave.map(([slug, doc]) => saveDoc(slug, doc)));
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

function scheduleDocSave(slug: string, doc: JSONContent): void {
    pendingDocs.set(slug, doc);
    scheduleFlush();
}

function scheduleMetaSave(meta: DraftMeta): void {
    pendingMeta = meta;
    scheduleFlush();
}

function forgetPendingDoc(slug: string): void {
    pendingDocs.delete(slug);
}

async function clearDraft(slug: string | null = null): Promise<void> {
    if (slug === null) {
        pendingDocs.clear();
        pendingMeta = null;
        await clearAll();
        return;
    }
    pendingDocs.delete(slug);
    await deleteDoc(slug);
}

export { flushDrafts, scheduleDocSave, scheduleMetaSave, forgetPendingDoc, clearDraft };
