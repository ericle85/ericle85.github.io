import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, type UseEditorOptions } from "@tiptap/react";
import { type ReactElement, type RefObject, useEffect } from "react";
import { baseExtensions } from "../../lib/extensions";
import { GhostText } from "../blocks/ghost-text";
import { registerDragHandle } from "../drag-handle/drag-handle";
import { registerBlockClipboard } from "./block-clipboard";
import { registerSelectionRect } from "./selection-rect";
import { registerSlashMenu } from "../slash-menu/slash-menu";

interface PageEditorProps {
    pageId: string;
    content: JSONContent;
    editable?: boolean;
    editor?: RefObject<Editor | null>;
    onContentChange?: (content: JSONContent) => void;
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

function attachEditorRef(
    target: RefObject<Editor | null> | undefined,
    pageEditor: Editor | null,
): (() => void) | undefined {
    if (!target) {
        return;
    }
    target.current = pageEditor;
    return () => {
        target.current = null;
    };
}

function PageEditor({ pageId, content, editable = false, editor, onContentChange }: PageEditorProps): ReactElement {
    const options: UseEditorOptions = {
        extensions: extensionsFor(editable),
        content,
        editable,
        onUpdate: ({ editor: live }) => onContentChange?.(live.getJSON()),
    };
    const pageEditor = useEditor(options, [editable]);

    useEffect(() => {
        registerSlashMenu(pageEditor, pageId);
    }, [pageEditor, pageId]);

    useEffect(() => {
        const stop = registerEditorExtras(pageEditor, editable);
        return () => stop?.();
    }, [pageEditor, editable]);

    useEffect(() => attachEditorRef(editor, pageEditor), [pageEditor, editor]);

    return <EditorContent editor={pageEditor} />;
}

export { PageEditor };
export type { PageEditorProps };
