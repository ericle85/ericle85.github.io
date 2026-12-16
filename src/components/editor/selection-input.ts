import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { isSlashMenuOpen } from "../slash-menu/slash-menu";
import {
    blockEls,
    clearCaret,
    clearSelection,
    deleteSelected,
    hidePointer,
    markSelected,
    selectedIndices,
} from "./block-selection";
import { selectionRows } from "./selection-rows";

interface SelectionInput {
    mouseDown: (event: MouseEvent) => boolean;
    clickBlock: (event: MouseEvent, row: number) => void;
    keyDown: (event: KeyboardEvent) => boolean;
}

interface SelectionRange {
    anchor: number;
    head: number;
    doc: PMNode;
    signature: string;
}

function cursorRow(editor: Editor): number {
    const { doc, selection } = editor.state;
    const pos = selection.from;
    return selectionRows(doc).reduce((closest, row, index) => {
        if (row.pos <= pos && pos < row.pos + row.node.nodeSize) {
            return index;
        }
        return closest;
    }, -1);
}

function rowAtTarget(editor: Editor, target: EventTarget | null): number {
    if (!(target instanceof HTMLElement)) {
        return -1;
    }
    return blockEls(editor).reduce((closest, block, index) => {
        if (block.contains(target)) {
            return index;
        }
        return closest;
    }, -1);
}

function foreignField(editor: Editor, target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    const field = target.closest("input, textarea, select, [contenteditable]");
    return field !== null && field !== editor.view.dom;
}

function selectRows(editor: Editor, indices: number[]): void {
    clearCaret(editor);
    markSelected(editor, indices);
}

function selectAll(editor: Editor, target: EventTarget | null): void {
    const row = cursorRow(editor);
    if (target === editor.view.dom && row >= 0 && selectedIndices(editor).length === 0) {
        selectRows(editor, [row]);
        return;
    }
    selectRows(
        editor,
        selectionRows(editor.state.doc).map((_, index) => index),
    );
}

function escapeSelection(editor: Editor, target: EventTarget | null): boolean {
    if (selectedIndices(editor).length > 0) {
        clearSelection(editor);
        return true;
    }
    const row = cursorRow(editor);
    if (target === editor.view.dom && row >= 0) {
        selectRows(editor, [row]);
        return true;
    }
    return false;
}

function toggleRow(editor: Editor, index: number): void {
    const rows = selectionRows(editor.state.doc);
    const { pos } = rows[index]!;
    const indices = selectedIndices(editor);
    const owner = indices.find((i) => pos >= rows[i]!.pos && pos < rows[i]!.pos + rows[i]!.node.nodeSize);
    if (typeof owner === "number") {
        selectRows(
            editor,
            indices.filter((i) => i !== owner),
        );
        return;
    }
    selectRows(editor, [...indices, index]);
}

interface RangeControls {
    current: () => SelectionRange | null;
    expand: (anchor: number, head: number) => void;
    reset: () => void;
}

function createRange(editor: Editor): RangeControls {
    let range: SelectionRange | null = null;
    const current = () => {
        if (range?.doc === editor.state.doc && range.signature === selectedIndices(editor).join(",")) {
            return range;
        }
        return null;
    };
    const expand = (anchor: number, head: number): void => {
        const start = Math.min(anchor, head);
        selectRows(
            editor,
            Array.from({ length: Math.abs(head - anchor) + 1 }, (_, index) => start + index),
        );
        range = { anchor, head, doc: editor.state.doc, signature: selectedIndices(editor).join(",") };
    };
    return {
        current,
        expand,
        reset: () => {
            range = null;
        },
    };
}

function handleArrow(editor: Editor, range: RangeControls, event: KeyboardEvent): boolean {
    const indices = selectedIndices(editor);
    if (indices.length === 0 || event.metaKey || event.ctrlKey || event.altKey) {
        return false;
    }
    const down = event.key === "ArrowDown";
    let anchor = indices.at(-1)!;
    let head = indices[0]!;
    let delta = -1;
    if (down) {
        [anchor, head] = [head, anchor];
        delta = 1;
    }
    const previous = range.current();
    const next = Math.max(0, Math.min(selectionRows(editor.state.doc).length - 1, (previous?.head ?? head) + delta));
    hidePointer(editor);
    blockEls(editor)[next]?.scrollIntoView({ block: "nearest" });
    if (event.shiftKey) {
        range.expand(previous?.anchor ?? anchor, next);
        return true;
    }
    range.expand(next, next);
    return true;
}

function openSelected(editor: Editor): boolean {
    const indices = selectedIndices(editor);
    if (indices.length === 0) {
        return false;
    }
    const row = selectionRows(editor.state.doc)[indices[0]!];
    if (!row) {
        return false;
    }
    clearSelection(editor);
    if (row.node.isTextblock) {
        const pos = row.pos + row.node.nodeSize - 1;
        const selection = TextSelection.near(editor.state.doc.resolve(pos));
        editor.chain().focus().setTextSelection({ from: selection.from, to: selection.to }).run();
        return true;
    }
    editor.chain().focus().setNodeSelection(row.pos).run();
    return true;
}

function clickBlock(editor: Editor, event: MouseEvent, row: number): void {
    clearSelection(editor);
    const coords = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
    const rows = selectionRows(editor.state.doc);
    const pos = coords?.pos ?? rows[row]?.pos ?? rows[0]?.pos ?? 0;
    const selection = TextSelection.near(editor.state.doc.resolve(pos));
    editor.chain().focus().setTextSelection({ from: selection.from, to: selection.to }).run();
}

function createSelectionInput(editor: Editor): SelectionInput {
    const range = createRange(editor);
    const mouseDown = (event: MouseEvent): boolean => {
        const row = rowAtTarget(editor, event.target);
        if (event.button !== 0 || !event.shiftKey || row < 0) {
            range.reset();
            return false;
        }
        if (event.metaKey || event.altKey) {
            range.reset();
            toggleRow(editor, row);
            return true;
        }
        const anchor = range.current()?.anchor ?? selectedIndices(editor)[0] ?? cursorRow(editor);
        range.expand(Math.max(0, anchor), row);
        return true;
    };
    const keyDown = (event: KeyboardEvent): boolean => {
        if (event.isComposing || foreignField(editor, event.target) || isSlashMenuOpen()) {
            return false;
        }
        if (event.key === "Escape") {
            range.reset();
            return escapeSelection(editor, event.target);
        }
        if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "a") {
            range.reset();
            selectAll(editor, event.target);
            return true;
        }
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            return handleArrow(editor, range, event);
        }
        if (event.key === "Enter") {
            return openSelected(editor);
        }
        return (event.key === "Backspace" || event.key === "Delete") && deleteSelected(editor);
    };
    return { mouseDown, clickBlock: (event, row) => clickBlock(editor, event, row), keyDown };
}

export { createSelectionInput, type SelectionInput };
