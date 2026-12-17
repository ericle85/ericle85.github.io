import type { Editor, JSONContent } from "@tiptap/core";
import type { ReactElement, RefObject } from "react";
import { getTitle } from "../../lib/store";
import { PageEditor } from "../editor/page-editor";
import { PageTitle } from "./page-title";

interface PageContentProps {
    pageId: string;
    content: JSONContent;
    isEditing?: boolean;
    editor?: RefObject<Editor | null>;
    onContentChange?: (content: JSONContent) => void;
}

function PageContent({
    pageId,
    content,
    isEditing: editing = false,
    editor,
    onContentChange: onChange,
}: PageContentProps): ReactElement {
    const title = <PageTitle title={getTitle(pageId)} pageId={pageId} isEditing={editing} editor={editor} />;
    const body = (
        <PageEditor pageId={pageId} content={content} editable={editing} editor={editor} onContentChange={onChange} />
    );

    return <div className="page-content">{[title, body]}</div>;
}

export { PageContent };
export type { PageContentProps };
