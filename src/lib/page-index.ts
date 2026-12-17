import type { JSONContent } from "@tiptap/core";
import type { PageEntry } from "./nav";
import { titleToPath } from "./page-paths";

interface TitlePathRequest {
    pageList: PageEntry[];
    contents: Map<string, JSONContent>;
    title: string;
    pageId: string;
    previous?: string;
}

function findEntry(pageList: PageEntry[], pageId: string): PageEntry | null {
    return pageList.find((entry) => entry.slug === pageId) ?? null;
}

function pageTitle(pageList: PageEntry[], pageId: string): string {
    return findEntry(pageList, pageId)?.title ?? pageId;
}

function resolvePagePath(pageList: PageEntry[], path: string): string {
    return pageList.find((entry) => entry.path === path)?.slug ?? path;
}

function pageHref(pageList: PageEntry[], pageId: string): string {
    if (pageId === "home") {
        return "/";
    }
    const path = findEntry(pageList, pageId)?.path ?? pageId;
    return `/${path}`;
}

function isTitlePathTaken(request: TitlePathRequest, path: string): boolean {
    if (path === "home" || (path !== request.pageId && request.contents.has(path))) {
        return true;
    }
    return request.pageList.some(
        (entry) => entry.slug !== request.pageId && (entry.slug === path || entry.path === path),
    );
}

function nextTitlePath(request: TitlePathRequest): string | undefined {
    const base = titleToPath(request.title);
    if (!base || request.pageId === "home") {
        return request.previous;
    }
    let path = base;
    let suffix = 1;
    while (isTitlePathTaken(request, path)) {
        suffix += 1;
        path = `${base}-${suffix}`;
    }
    return path;
}

export { nextTitlePath, pageHref, pageTitle, resolvePagePath };
export type { TitlePathRequest };
