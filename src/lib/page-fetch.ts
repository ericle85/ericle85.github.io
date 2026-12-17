import type { JSONContent } from "@tiptap/core";
import type { PageEntry } from "./nav";
import { isPageContent, isPageList } from "./page-checks";

async function fetchJson(path: string): Promise<unknown> {
    const response = await fetch(path).catch(() => null);
    if (response === null || !response.ok) {
        return null;
    }
    return response.json().catch(() => null);
}

async function fetchPageList(): Promise<PageEntry[]> {
    const data = await fetchJson("/pages/index.json");
    if (!isPageList(data)) {
        return [];
    }
    return data;
}

async function fetchPageContent(pageId: string): Promise<JSONContent | null> {
    const data = await fetchJson(`/pages/${pageId}.json`);
    if (!isPageContent(data)) {
        return null;
    }
    return data;
}

export { fetchPageContent, fetchPageList };
