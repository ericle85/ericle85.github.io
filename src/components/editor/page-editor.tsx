import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import type { ReactElement, RefObject } from "react";
import { useSlashMenu } from "../slash-menu/use-slash-menu";
import { useEditorExtras } from "./use-editor-extras";
import { useEditorRef } from "./use-editor-ref";
import { usePageEditor } from "./use-page-editor";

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
