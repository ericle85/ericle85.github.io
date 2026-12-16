import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, type UseEditorOptions } from "@tiptap/react";
import { type ReactElement, type RefObject, useEffect, useRef } from "react";
import { baseExtensions } from "../../lib/extensions";
import { GhostText } from "../blocks/ghost-text";
import { registerDragHandle } from "../drag-handle/drag-handle";
import { registerBlockClipboard } from "./block-clipboard";
import { registerSelectionRect } from "./selection-rect";
import { registerSlashMenu } from "../slash-menu/slash-menu";

interface PageEditorProps {
    slug: string;
    doc: JSONContent;
    editable: boolean;
    editorRef: RefObject<Editor | null>;
    onDocChange: (doc: JSONContent) => void;
}

function extensionsFor(editable: boolean) {
    if (editable) {
        return [...baseExtensions, GhostText];
    }
    return baseExtensions;
}

function registerEditorExtras(editor: Editor | null, editable: boolean): (() => void) | null {
    if (!editor || !editable) {
        return null;
    }
    const { stop: stopRect, grabSelected } = registerSelectionRect(editor);
    const stopDrag = registerDragHandle(editor, grabSelected);
    const stopClipboard = registerBlockClipboard(editor);
    return () => {
        stopClipboard();
        stopDrag();
        stopRect();
    };
}

function PageEditor({ slug, doc, editable, editorRef, onDocChange }: PageEditorProps): ReactElement {
    const options: UseEditorOptions = {
        extensions: extensionsFor(editable),
        content: doc,
        editable,
        onUpdate: ({ editor: live }) => onDocChange(live.getJSON()),
    };
    const editor = useEditor(options, [editable]);
    const slugRef = useRef(slug);
    slugRef.current = slug;

    useEffect(() => {
        registerSlashMenu(editor, () => slugRef.current);
    }, [editor]);

    useEffect(() => {
        const stop = registerEditorExtras(editor, editable);
        return () => stop?.();
    }, [editor, editable]);

    useEffect(() => {
        editorRef.current = editor;
        return () => {
            editorRef.current = null;
        };
    }, [editor, editorRef]);

    return <EditorContent editor={editor} />;
}

export { PageEditor };
export type { PageEditorProps };
