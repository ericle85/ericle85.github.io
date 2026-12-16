import type { JSONContent } from "@tiptap/core";
import type { ManifestEntry } from "./nav";

interface DraftMeta {
    manifest: ManifestEntry[];
    autoSlugs: string[];
    slugAliases: [string, string][];
    untitledCount: number;
}

interface Backend {
    get: (key: string) => Promise<unknown>;
    set: (key: string, value: unknown) => Promise<void>;
    delete: (key: string) => Promise<void>;
    keys: () => Promise<string[]>;
}

const DB_NAME = "site-drafts";
const STORE_NAME = "kv";
const DB_VERSION = 1;
const META_KEY = "v1:meta";
const DOC_PREFIX = "v1:doc:";

let databasePromise: Promise<IDBDatabase | null> | null = null;
let customBackend: Backend | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
    if (!globalThis.indexedDB) {
        return Promise.resolve(null);
    }
    return new Promise((resolve) => {
        const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
    });
}

function getDatabase(): Promise<IDBDatabase | null> {
    if (databasePromise === null) {
        databasePromise = openDatabase();
    }
    return databasePromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function idbGet(key: string): Promise<unknown> {
    const db = await getDatabase();
    if (db === null) {
        return null;
    }
    return requestResult(db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(key));
}

async function idbSet(key: string, value: unknown): Promise<void> {
    const db = await getDatabase();
    if (db === null) {
        return;
    }
    await requestResult(db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(value, key));
}

async function idbDelete(key: string): Promise<void> {
    const db = await getDatabase();
    if (db === null) {
        return;
    }
    await requestResult(db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(key));
}

async function idbKeys(): Promise<string[]> {
    const db = await getDatabase();
    if (db === null) {
        return [];
    }
    const keys = await requestResult(db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAllKeys());
    return keys.map(String);
}

const idbBackend: Backend = {
    get: idbGet,
    set: idbSet,
    delete: idbDelete,
    keys: idbKeys,
};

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

function isDraftMeta(value: unknown): value is DraftMeta {
    if (value === null || typeof value !== "object") {
        return false;
    }
    const candidate = value as Partial<DraftMeta>;
    return (
        Array.isArray(candidate.manifest) &&
        Array.isArray(candidate.autoSlugs) &&
        Array.isArray(candidate.slugAliases) &&
        typeof candidate.untitledCount === "number"
    );
}

async function loadMeta(): Promise<DraftMeta | null> {
    const stored = await activeBackend()
        .get(META_KEY)
        .catch(() => null);
    if (isDraftMeta(stored)) {
        return stored;
    }
    return null;
}

function isDocKey(key: string): boolean {
    return key.startsWith(DOC_PREFIX);
}

async function loadDocEntry(key: string): Promise<[string, JSONContent] | null> {
    const value = await activeBackend()
        .get(key)
        .catch(() => null);
    if (value === null || typeof value !== "object") {
        return null;
    }
    return [key.slice(DOC_PREFIX.length), value as JSONContent];
}

async function loadDocs(): Promise<[string, JSONContent][]> {
    const keys = await activeBackend()
        .keys()
        .catch(() => []);
    const entries = await Promise.all(keys.filter(isDocKey).map(loadDocEntry));
    return entries.filter((entry): entry is [string, JSONContent] => entry !== null);
}

async function saveMeta(meta: DraftMeta): Promise<void> {
    await activeBackend()
        .set(META_KEY, meta)
        .catch(() => null);
}

async function saveDoc(slug: string, doc: JSONContent): Promise<void> {
    await activeBackend()
        .set(`${DOC_PREFIX}${slug}`, doc)
        .catch(() => null);
}

async function deleteDoc(slug: string): Promise<void> {
    await activeBackend()
        .delete(`${DOC_PREFIX}${slug}`)
        .catch(() => null);
}

function deleteDraftKey(key: string): Promise<unknown> {
    return activeBackend()
        .delete(key)
        .catch(() => null);
}

async function clearAll(): Promise<void> {
    const keys = await activeBackend()
        .keys()
        .catch(() => []);
    const draftKeys = keys.filter((key) => isDocKey(key) || key === META_KEY);
    await Promise.all(draftKeys.map(deleteDraftKey));
}

export { setBackend, persistenceAvailable, loadMeta, loadDocs, saveMeta, saveDoc, deleteDoc, clearAll };
export type { Backend, DraftMeta };
