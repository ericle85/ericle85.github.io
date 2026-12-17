import type { Editor, JSONContent } from "@tiptap/core";
import type { ReactElement, RefObject } from "react";
import { NotFound } from "./page-chrome";
import { renderPage } from "./render-page";
import type { PageState } from "./use-page-view";

interface PageBodyProps {
    pageId: string;
    pageState: PageState;
    isEditing: boolean;
    editor: RefObject<Editor | null>;
    onContentChange: (content: JSONContent) => void;
}

function PageBody({ pageId, pageState, isEditing, editor, onContentChange }: PageBodyProps): ReactElement | null {
    switch (pageState.kind) {
        case "loading": {
            return null;
        }
        case "missing": {
            return <NotFound />;
        }
        case "ready": {
            return renderPage({ pageId, content: pageState.content, isEditing, editor, onContentChange });
        }
        default: {
            const exhaustive: never = pageState;
            return exhaustive;
        }
    }
}

export { PageBody };
