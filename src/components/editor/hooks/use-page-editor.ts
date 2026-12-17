import type { Editor, JSONContent } from "@tiptap/core";
import { useEditor, type UseEditorOptions } from "@tiptap/react";
import { baseExtensions } from "../../../lib/extensions";
import { GhostText } from "../blocks/ghost-text";

interface PageEditorOptions {
    content: JSONContent;
    editable: boolean;
    onContentChange?: (content: JSONContent) => void;
}

function extensionsFor(editable: boolean) {
    if (editable) {
        return [...baseExtensions, GhostText];
    }
    return baseExtensions;
}

function usePageEditor({ content, editable, onContentChange }: PageEditorOptions): Editor | null {
    const options: UseEditorOptions = {
        extensions: extensionsFor(editable),
        content,
        editable,
        onUpdate: ({ editor }) => onContentChange?.(editor.getJSON()),
    };
    return useEditor(options, [editable]);
}

export { usePageEditor };
export type { PageEditorOptions };
