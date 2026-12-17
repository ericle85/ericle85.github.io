import type { JSONContent } from "@tiptap/core";
import { useEffect, useState } from "react";
import { flushDrafts, loadContent, setContent } from "../../lib/store";

type PageState = { kind: "loading" } | { kind: "missing" } | { kind: "ready"; content: JSONContent };

interface OpenedPage {
    pageId: string;
    content: JSONContent | null;
}

interface OpenPage {
    pageState: PageState;
    saveEditsLocally: (content: JSONContent) => void;
}

function toPageState(opened: OpenedPage | null, pageId: string | null): PageState {
    if (opened === null || pageId === null || opened.pageId !== pageId) {
        return { kind: "loading" };
    }
    if (opened.content === null) {
        return { kind: "missing" };
    }
    return { kind: "ready", content: opened.content };
}

interface LoadGuard {
    active: boolean;
}

type SetOpenedPage = (opened: OpenedPage) => void;

async function readOpenedPage(pageId: string, guard: LoadGuard, setOpened: SetOpenedPage): Promise<void> {
    const content = await loadContent(pageId);
    if (!guard.active) {
        return;
    }
    setOpened({ pageId, content });
}

function finishLoading(guard: LoadGuard): void {
    guard.active = false;
    flushDrafts();
}

function startLoadingPage(pageId: string | null, setOpened: SetOpenedPage): (() => void) | undefined {
    if (pageId === null) {
        return;
    }
    const guard: LoadGuard = { active: true };
    readOpenedPage(pageId, guard, setOpened);
    return () => finishLoading(guard);
}

function savePageEdits(pageId: string | null, content: JSONContent, setOpened: SetOpenedPage): void {
    if (pageId === null) {
        return;
    }
    setContent(pageId, content);
    setOpened({ pageId, content });
}

function useOpenPage(pageId: string | null): OpenPage {
    const [opened, setOpened] = useState<OpenedPage | null>(null);
    useEffect(() => startLoadingPage(pageId, setOpened), [pageId]);
    const saveEditsLocally = (content: JSONContent) => savePageEdits(pageId, content, setOpened);
    return { pageState: toPageState(opened, pageId), saveEditsLocally };
}

export { useOpenPage };
export type { PageState };
