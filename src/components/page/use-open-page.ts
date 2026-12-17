import type { JSONContent } from "@tiptap/core";
import { setContent } from "../../lib/store";
import { type OpenedPage, type SetOpenedPage, usePageContent } from "./use-page-content";

type PageState = { kind: "loading" } | { kind: "missing" } | { kind: "ready"; content: JSONContent };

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

function savePageEdits(pageId: string | null, content: JSONContent, setOpened: SetOpenedPage): void {
    if (pageId === null) {
        return;
    }
    setContent(pageId, content);
    setOpened({ pageId, content });
}

function useOpenPage(pageId: string | null): OpenPage {
    const { opened, setOpened } = usePageContent(pageId);
    const saveEditsLocally = (content: JSONContent) => savePageEdits(pageId, content, setOpened);
    return { pageState: toPageState(opened, pageId), saveEditsLocally };
}

export { useOpenPage };
export type { PageState };
