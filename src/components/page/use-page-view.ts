import type { JSONContent } from "@tiptap/core";
import { useEffect, useState } from "react";
import { type ManifestEntry, breadcrumbs } from "../../lib/nav";
import { flushDrafts, loadDoc, setDoc, useAllPages } from "../../lib/store";

type PageState = { kind: "loading" } | { kind: "missing" } | { kind: "ready"; content: JSONContent };

interface OpenedPage {
    pageId: string;
    content: JSONContent | null;
}

interface PageView {
    hasLocalEdits: boolean;
    pageState: PageState;
    breadcrumbs: ManifestEntry[];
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

function usePageView(pageId: string | null): PageView {
    const { pageList, hasLocalEdits } = useAllPages();
    const [opened, setOpened] = useState<OpenedPage | null>(null);
    useEffect(() => {
        if (pageId === null) {
            return;
        }
        let active = true;
        const read = async () => {
            const content = await loadDoc(pageId);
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
        setDoc(pageId, content);
        setOpened({ pageId, content });
    };
    return {
        hasLocalEdits,
        pageState: toPageState(opened, pageId),
        breadcrumbs: breadcrumbs(pageList, pageId || "home"),
        saveEditsLocally,
    };
}

export { usePageView };
export type { PageState };
