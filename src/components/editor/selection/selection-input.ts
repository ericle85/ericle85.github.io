import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { isSlashMenuOpen } from "../slash-menu/slash-menu";
import { blockElements, clearCaret, clearSelection, markSelected, selectedIndices } from "./block-selection";
import { deleteBlock } from "../blocks/block-operations";
import { hidePointer } from "./block-selection-plugin";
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

interface RangeControls {
    current: () => SelectionRange | null;
    expand: (anchor: number, head: number) => void;
    reset: () => void;
}

function cursorBlockIndex(editor: Editor): number {
    const { doc, selection } = editor.state;
    const pos = selection.from;
    const matches = selectionRows(doc).map((row) => row.pos <= pos && pos < row.pos + row.node.nodeSize);
    return matches.lastIndexOf(true);
}

function blockIndexAtTarget(editor: Editor, target: EventTarget | null): number {
    if (!(target instanceof HTMLElement)) {
        return -1;
    }
    const matches = blockElements(editor).map((block) => block.contains(target));
    return matches.lastIndexOf(true);
}

function isForeignField(editor: Editor, target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    const field = target.closest("input, textarea, select, [contenteditable]");
    return field !== null && field !== editor.view.dom;
}

function selectBlocks(editor: Editor, indices: number[]): void {
    clearCaret(editor);
    markSelected(editor, indices);
}

function selectAllBlocks(editor: Editor, target: EventTarget | null): void {
    const row = cursorBlockIndex(editor);
    const insideEmptySelection = target === editor.view.dom && row >= 0 && selectedIndices(editor).length === 0;
    if (insideEmptySelection) {
        selectBlocks(editor, [row]);
        return;
    }
    selectBlocks(
        editor,
        selectionRows(editor.state.doc).map((_, index) => index),
    );
}

function handleEscape(editor: Editor, target: EventTarget | null): boolean {
    if (selectedIndices(editor).length > 0) {
        clearSelection(editor);
        return true;
    }
    const row = cursorBlockIndex(editor);
    if (target === editor.view.dom && row >= 0) {
        selectBlocks(editor, [row]);
        return true;
    }
    return false;
}

function ownerIndex(editor: Editor, rowIndex: number): number | undefined {
    const rows = selectionRows(editor.state.doc);
    const { pos } = rows[rowIndex]!;
    return selectedIndices(editor).find((index) => {
        const row = rows[index]!;
        return pos >= row.pos && pos < row.pos + row.node.nodeSize;
    });
}

function toggleBlock(editor: Editor, index: number): void {
    const owner = ownerIndex(editor, index);
    if (typeof owner === "number") {
        const remaining = selectedIndices(editor).filter((selected) => selected !== owner);
        selectBlocks(editor, remaining);
        return;
    }
    selectBlocks(editor, [...selectedIndices(editor), index]);
}

function activeRange(range: SelectionRange | null, editor: Editor): SelectionRange | null {
    if (range?.doc !== editor.state.doc) {
        return null;
    }
    if (range.signature !== selectedIndices(editor).join(",")) {
        return null;
    }
    return range;
}

function expandRange(editor: Editor, anchor: number, head: number): SelectionRange {
    const start = Math.min(anchor, head);
    const length = Math.abs(head - anchor) + 1;
    selectBlocks(
        editor,
        Array.from({ length }, (_, index) => start + index),
    );
    return { anchor, head, doc: editor.state.doc, signature: selectedIndices(editor).join(",") };
}

function createRange(editor: Editor): RangeControls {
    let range: SelectionRange | null = null;
    const setRange = (anchor: number, head: number): void => {
        range = expandRange(editor, anchor, head);
    };
    const resetRange = (): void => {
        range = null;
    };
    return {
        current: () => activeRange(range, editor),
        expand: setRange,
        reset: resetRange,
    };
}

function arrowEnds(indices: number[], down: boolean): { anchor: number; head: number; delta: number } {
    if (down) {
        return { anchor: indices[0]!, head: indices.at(-1)!, delta: 1 };
    }
    return { anchor: indices.at(-1)!, head: indices[0]!, delta: -1 };
}

function nextArrowIndex(editor: Editor, range: RangeControls, step: { head: number; delta: number }): number {
    const previous = range.current();
    const lastIndex = selectionRows(editor.state.doc).length - 1;
    return Math.max(0, Math.min(lastIndex, (previous?.head ?? step.head) + step.delta));
}

function handleArrow(editor: Editor, range: RangeControls, event: KeyboardEvent): boolean {
    const indices = selectedIndices(editor);
    if (indices.length === 0 || event.metaKey || event.ctrlKey || event.altKey) {
        return false;
    }
    const ends = arrowEnds(indices, event.key === "ArrowDown");
    const next = nextArrowIndex(editor, range, ends);
    hidePointer(editor);
    blockElements(editor)[next]?.scrollIntoView({ block: "nearest" });
    if (event.shiftKey) {
        range.expand(range.current()?.anchor ?? ends.anchor, next);
        return true;
    }
    range.expand(next, next);
    return true;
}

function caretPositionForRow(row: { pos: number; node: PMNode }): number {
    return row.pos + row.node.nodeSize - 1;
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
    if (!row.node.isTextblock) {
        editor.chain().focus().setNodeSelection(row.pos).run();
        return true;
    }
    const selection = TextSelection.near(editor.state.doc.resolve(caretPositionForRow(row)));
    editor.chain().focus().setTextSelection({ from: selection.from, to: selection.to }).run();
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

function mouseDown(editor: Editor, range: RangeControls, event: MouseEvent): boolean {
    const row = blockIndexAtTarget(editor, event.target);
    if (event.button !== 0 || !event.shiftKey || row < 0) {
        range.reset();
        return false;
    }
    if (event.metaKey || event.altKey) {
        range.reset();
        toggleBlock(editor, row);
        return true;
    }
    const anchor = range.current()?.anchor ?? selectedIndices(editor)[0] ?? cursorBlockIndex(editor);
    range.expand(Math.max(0, anchor), row);
    return true;
}

function keyDown(editor: Editor, range: RangeControls, event: KeyboardEvent): boolean {
    if (event.isComposing || isForeignField(editor, event.target) || isSlashMenuOpen()) {
        return false;
    }
    if (event.key === "Escape") {
        range.reset();
        return handleEscape(editor, event.target);
    }
    const commandKey = event.metaKey || event.ctrlKey;
    const plainCommand = commandKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "a";
    if (plainCommand) {
        range.reset();
        selectAllBlocks(editor, event.target);
        return true;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        return handleArrow(editor, range, event);
    }
    if (event.key === "Enter") {
        return openSelected(editor);
    }
    return (event.key === "Backspace" || event.key === "Delete") && deleteBlock(editor);
}

function createSelectionInput(editor: Editor): SelectionInput {
    const range = createRange(editor);
    return {
        mouseDown: (event) => mouseDown(editor, range, event),
        clickBlock: (event, row) => clickBlock(editor, event, row),
        keyDown: (event) => keyDown(editor, range, event),
    };
}

export { createSelectionInput, type SelectionInput };
