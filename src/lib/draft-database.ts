interface Backend {
    get: (key: string) => Promise<unknown>;
    set: (key: string, value: unknown) => Promise<void>;
    delete: (key: string) => Promise<void>;
    keys: () => Promise<string[]>;
}

const DB_NAME = "site-drafts";
const STORE_NAME = "kv";
const DB_VERSION = 1;

let databasePromise: Promise<IDBDatabase | null> | null = null;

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

function storeFor(db: IDBDatabase, mode: IDBTransactionMode): IDBObjectStore {
    return db.transaction(STORE_NAME, mode).objectStore(STORE_NAME);
}

async function idbGet(key: string): Promise<unknown> {
    const db = await getDatabase();
    if (db === null) {
        return null;
    }
    return requestResult(storeFor(db, "readonly").get(key));
}

async function idbSet(key: string, value: unknown): Promise<void> {
    const db = await getDatabase();
    if (db === null) {
        return;
    }
    await requestResult(storeFor(db, "readwrite").put(value, key));
}

async function idbDelete(key: string): Promise<void> {
    const db = await getDatabase();
    if (db === null) {
        return;
    }
    await requestResult(storeFor(db, "readwrite").delete(key));
}

async function idbKeys(): Promise<string[]> {
    const db = await getDatabase();
    if (db === null) {
        return [];
    }
    const keys = await requestResult(storeFor(db, "readonly").getAllKeys());
    return keys.map(String);
}

const idbBackend: Backend = {
    get: idbGet,
    set: idbSet,
    delete: idbDelete,
    keys: idbKeys,
};

export { idbBackend };
export type { Backend };
