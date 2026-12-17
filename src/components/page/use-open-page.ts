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

function useOpenPage(pageId: string | null): OpenPage {
    const [opened, setOpened] = useState<OpenedPage | null>(null);
    useEffect(() => {
        if (pageId === null) {
            return;
        }
        let active = true;
        const read = async () => {
            const content = await loadContent(pageId);
            if (active) {
                setOpened({ pageId, content });
            }
        };
        read();
        return () => {
            active = false;
            flushDrafts();
        };
    }, [pageId]);
    const saveEditsLocally = (content: JSONContent) => {
        if (pageId === null) {
            return;
        }
        setContent(pageId, content);
        setOpened({ pageId, content });
    };
    return { pageState: toPageState(opened, pageId), saveEditsLocally };
}

export { useOpenPage };
export type { PageState };
