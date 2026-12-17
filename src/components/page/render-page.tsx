import type { Editor, JSONContent } from "@tiptap/core";
import type { ReactElement, RefObject } from "react";
import { getTitle } from "../../lib/store";
import { PageEditor } from "../editor/page-editor";
import { PageTitleDisplay } from "./page-title";

interface RenderPageProps {
    pageId: string;
    content: JSONContent;
    isEditing?: boolean;
    editor?: RefObject<Editor | null>;
    onContentChange?: (content: JSONContent) => void;
}

function renderPage({ pageId, content, isEditing = false, editor, onContentChange }: RenderPageProps): ReactElement {
    const titleProps = { title: getTitle(pageId), pageId, isEditing, editor };
    const editorProps = { pageId, content, editable: isEditing, editor, onContentChange };
    const children = [<PageTitleDisplay key="title" {...titleProps} />, <PageEditor key="editor" {...editorProps} />];

    return <div className="page-content">{children}</div>;
}

export { renderPage };
export type { RenderPageProps };
