import type { Editor, JSONContent } from "@tiptap/core";
import type { ReactElement, RefObject } from "react";
import { NotFound } from "./page-chrome";
import { renderPage } from "./render-page";
import type { PageState } from "./use-open-page";

interface PageBodyProps {
    pageId: string;
    pageState: PageState;
    isEditing: boolean;
    editor: RefObject<Editor | null>;
    onContentChange: (content: JSONContent) => void;
}

function PageBody(props: PageBodyProps): ReactElement | null {
    const { pageId, pageState, isEditing, editor, onContentChange } = props;
    if (pageState.kind === "loading") {
        return null;
    }
    if (pageState.kind === "missing") {
        return <NotFound />;
    }
    const { content } = pageState;
    return renderPage({ pageId, content, isEditing, editor, onContentChange });
}

export { PageBody };
