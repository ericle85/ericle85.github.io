import type { JSONContent } from "@tiptap/core";
import { useEffect, useState } from "react";
import { flushDrafts, loadContent } from "../../lib/store";

interface OpenedPage {
    pageId: string;
    content: JSONContent | null;
}

type SetOpenedPage = (opened: OpenedPage | null) => void;

interface LoadGuard {
    active: boolean;
}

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

function usePageContent(pageId: string | null): { opened: OpenedPage | null; setOpened: SetOpenedPage } {
    const [opened, setOpened] = useState<OpenedPage | null>(null);
    useEffect(() => startLoadingPage(pageId, setOpened), [pageId]);
    return { opened, setOpened };
}

export { usePageContent };
export type { OpenedPage, SetOpenedPage };
