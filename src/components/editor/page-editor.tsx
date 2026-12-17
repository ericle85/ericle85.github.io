import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import type { ReactElement, RefObject } from "react";
import { useSlashMenu } from "./slash-menu/use-slash-menu";
import { useEditorExtras } from "./hooks/use-editor-extras";
import { useEditorRef } from "./hooks/use-editor-ref";
import { usePageEditor } from "./hooks/use-page-editor";

interface PageEditorProps {
    pageId: string;
    content: JSONContent;
    editable?: boolean;
    editor?: RefObject<Editor | null>;
    onContentChange?: (content: JSONContent) => void;
}

function PageEditor({ pageId, content, editable = false, editor, onContentChange }: PageEditorProps): ReactElement {
    const pageEditor = usePageEditor({ content, editable, onContentChange });
    useSlashMenu(pageEditor, pageId);
    useEditorExtras(pageEditor, editable);
    useEditorRef(editor, pageEditor);

    return <EditorContent editor={pageEditor} />;
}

export { PageEditor };
export type { PageEditorProps };
