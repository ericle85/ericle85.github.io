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
    return (
        <div className="page-content">
            <PageTitleDisplay title={getTitle(pageId)} pageId={pageId} isEditing={isEditing} editor={editor} />
            <PageEditor
                key={pageId}
                pageId={pageId}
                content={content}
                editable={isEditing}
                editor={editor}
                onContentChange={onContentChange}
            />
        </div>
    );
}

export { renderPage };
export type { RenderPageProps };
