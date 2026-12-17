import type { JSONContent } from "@tiptap/core";
import { type Backend, idbBackend } from "./draft-database";
import type { PageEntry } from "./nav";
import { isPageContent, isPageList } from "./page-checks";

interface DraftMeta {
    manifest: PageEntry[];
}

const META_KEY = "v1:meta";
const DOC_PREFIX = "v1:doc:";

let customBackend: Backend | null = null;

function activeBackend(): Backend {
    if (customBackend !== null) {
        return customBackend;
    }
    return idbBackend;
}

function persistenceAvailable(): boolean {
    return customBackend !== null || Boolean(globalThis.indexedDB);
}

function setBackend(backend: Backend | null): void {
    customBackend = backend;
}

async function readKey(key: string): Promise<unknown> {
    return activeBackend()
        .get(key)
        .catch(() => null);
}

async function writeKey(key: string, value: unknown): Promise<void> {
    await activeBackend()
        .set(key, value)
        .catch(() => null);
}

async function removeKey(key: string): Promise<void> {
    await activeBackend()
        .delete(key)
        .catch(() => null);
}

async function listKeys(): Promise<string[]> {
    return activeBackend()
        .keys()
        .catch(() => []);
}

function isDraftMeta(value: unknown): value is DraftMeta {
    if (value === null || typeof value !== "object" || !("manifest" in value)) {
        return false;
    }
    return isPageList(value.manifest);
}

function isDocKey(key: string): boolean {
    return key.startsWith(DOC_PREFIX);
}

function docKey(pageId: string): string {
    return `${DOC_PREFIX}${pageId}`;
}

async function loadDraftPageList(): Promise<DraftMeta | null> {
    const stored = await readKey(META_KEY);
    if (isDraftMeta(stored)) {
        return stored;
    }
    return null;
}

async function loadDraftContentEntry(key: string): Promise<[string, JSONContent] | null> {
    const value = await readKey(key);
    if (!isPageContent(value)) {
        return null;
    }
    return [key.slice(DOC_PREFIX.length), value];
}

async function loadDraftContents(): Promise<[string, JSONContent][]> {
    const keys = await listKeys();
    const entries = await Promise.all(keys.filter(isDocKey).map(loadDraftContentEntry));
    return entries.filter((entry): entry is [string, JSONContent] => entry !== null);
}

async function saveDraftPageList(meta: DraftMeta): Promise<void> {
    await writeKey(META_KEY, meta);
}

async function saveDraftContent(pageId: string, content: JSONContent): Promise<void> {
    await writeKey(docKey(pageId), content);
}

async function deleteDraftContent(pageId: string): Promise<void> {
    await removeKey(docKey(pageId));
}

async function clearDraftStorage(): Promise<void> {
    const keys = await listKeys();
    const draftKeys = keys.filter((key) => isDocKey(key) || key === META_KEY);
    await Promise.all(draftKeys.map((key) => removeKey(key)));
}

export {
    setBackend,
    persistenceAvailable,
    loadDraftPageList,
    loadDraftContents,
    saveDraftPageList,
    saveDraftContent,
    deleteDraftContent,
    clearDraftStorage,
};
export type { DraftMeta };
export type { Backend } from "./draft-database";
