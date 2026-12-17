import type { Editor } from "@tiptap/core";
import { useEffect } from "react";
import { combineDisposers, type Disposer } from "../../../lib/dom";
import { registerDragHandle } from "../drag-handle/drag-handle";
import { registerBlockClipboard } from "../clipboard/block-clipboard";
import { registerSelectionRect } from "../selection/selection-rect";

function attachEditorExtras(editor: Editor | null, editable: boolean): Disposer | undefined {
    if (!editor || !editable) {
        return;
    }
    const selectionRect = registerSelectionRect(editor);
    const dragHandle = registerDragHandle(editor, selectionRect.grabSelected);
    const clipboard = registerBlockClipboard(editor);
    return combineDisposers(clipboard, dragHandle, selectionRect.stop);
}

function useEditorExtras(editor: Editor | null, editable: boolean): void {
    useEffect(() => attachEditorExtras(editor, editable), [editor, editable]);
}

export { useEditorExtras };
