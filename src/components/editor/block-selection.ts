import type { Editor } from "@tiptap/core";
import { TextSelection, type PluginKey, type Transaction } from "@tiptap/pm/state";
import { blockDescriptors } from "../drag-handle/drag-handle-drop";
import { DRAGGING_KEY, SELECTION_KEY } from "./block-selection-plugin";
import { insertNested, insertRows, moveRows, removeRows } from "./selection-row-moves";
import {
    canDropNested,
    dragRowIndices,
    nestedDropAt,
    type NestedDrop,
    type SelectionRow,
    selectedRows,
    selectionRows,
} from "./selection-rows";

function blockElements(editor: Editor): HTMLElement[] {
    return selectionRows(editor.state.doc).map(({ pos }) => editor.view.nodeDOM(pos) as HTMLElement);
}

function selectedIndices(editor: Editor): number[] {
    const selected = SELECTION_KEY.getState(editor.state);
    if (!selected) {
        return [];
    }
    return [...selected].sort((a, b) => a - b);
}

function dragIndices(editor: Editor, index: number): number[] {
    const rows = selectionRows(editor.state.doc);
    return dragRowIndices(rows, selectedRows(rows, selectedIndices(editor)), index);
}

function sameIndices(a: number[], b: number[]): boolean {
    return a.length === b.length && a.every((value, i) => value === b[i]);
}

function setBlockIndices(editor: Editor, key: PluginKey<Set<number>>, indices: number[]): void {
    editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta("skipTrailingNode", true);
        tr.setMeta(key, new Set(indices));
        dispatch?.(tr);
        return true;
    });
}

function clearCaret(editor: Editor): void {
    const { selection } = editor.state;
    if (!selection.empty) {
        editor.commands.setTextSelection(selection.from);
    }
    editor.view.dom.blur();
    editor.view.dom.ownerDocument.getSelection()?.removeAllRanges();
}

function markSelected(editor: Editor, indices: number[]): void {
    const rows = selectionRows(editor.state.doc);
    const next = selectedRows(rows, indices).map((row) => rows.indexOf(row));
    if (sameIndices(selectedIndices(editor), next)) {
        return;
    }
    setBlockIndices(editor, SELECTION_KEY, next);
}

function clearSelection(editor: Editor): void {
    if (selectedIndices(editor).length === 0) {
        return;
    }
    setBlockIndices(editor, SELECTION_KEY, []);
}

function markDragging(editor: Editor, indices: number[]): void {
    setBlockIndices(editor, DRAGGING_KEY, indices);
}

function clearDragging(editor: Editor): void {
    const indices = DRAGGING_KEY.getState(editor.state);
    if (indices && indices.size > 0) {
        markDragging(editor, []);
    }
}

function removeSelectedRows(tr: Transaction, indices: number[]): SelectionRow[] {
    const rows = selectedRows(selectionRows(tr.doc), indices);
    removeRows(
        tr,
        rows.map((row) => row.pos),
    );
    return rows;
}

function deleteSelected(editor: Editor): boolean {
    const indices = selectedIndices(editor);
    if (indices.length === 0) {
        return false;
    }
    editor.commands.command(({ tr, dispatch }) => {
        const rows = removeSelectedRows(tr, indices);
        const anchor = tr.mapping.map(rows[0]!.pos);
        tr.setSelection(TextSelection.near(tr.doc.resolve(anchor)));
        dispatch?.(tr);
        return true;
    });
    editor.commands.focus();
    return true;
}

interface SelectionDrop {
    slot: number;
    nested: NestedDrop | null;
    copy: boolean;
}

function nestedDropFor(editor: Editor, indices: number[], event: MouseEvent): NestedDrop | null {
    const rows = selectedRows(selectionRows(editor.state.doc), indices);
    if (rows.length > 0 && rows.every((row) => row.list)) {
        return nestedDropAt(editor, event);
    }
    return null;
}

function selectedDropIndex(editor: Editor, indices: number[], drop: SelectionDrop): number | null {
    const { doc } = editor.state;
    const rows = selectedRows(selectionRows(doc), indices);
    if (drop.nested && !canDropNested(rows, drop.nested, drop.copy)) {
        return null;
    }
    if (drop.nested || drop.copy) {
        return drop.slot;
    }
    const positions = new Set(rows.map((row) => row.pos));
    const top = blockDescriptors(doc)
        .map(({ pos }, index) => ({ pos, index }))
        .filter(({ pos }) => positions.has(pos))
        .map(({ index }) => index);
    const insertAt = drop.slot - top.filter((index) => index < drop.slot).length;
    if (rows.length === top.length && top.every((index, rank) => index === insertAt + rank)) {
        return null;
    }
    return insertAt;
}

function moveSelected(editor: Editor, indices: number[], drop: SelectionDrop): number[] | null {
    const insertAt = selectedDropIndex(editor, indices, drop);
    if (insertAt === null) {
        return null;
    }
    const { doc } = editor.state;
    const sources = selectedRows(selectionRows(doc), indices);
    let moving = sources;
    if (drop.copy) {
        moving = sources.map((row) => ({ ...row, node: doc.type.schema.nodeFromJSON(row.node.toJSON()) }));
    }
    const nodes = new Set(moving.map((row) => row.node));
    const positions = sources.filter(() => !drop.copy).map((row) => row.pos);
    moveRows(
        editor,
        positions,
        (tr) => (drop.nested && insertNested(tr, moving, drop.nested)) ?? insertRows(tr, moving, insertAt),
    );
    return selectionRows(editor.state.doc)
        .map(({ node }, index) => ({ node, index }))
        .filter(({ node }) => nodes.has(node))
        .map(({ index }) => index);
}

export {
    blockElements,
    clearCaret,
    clearDragging,
    clearSelection,
    deleteSelected,
    dragIndices,
    markDragging,
    markSelected,
    moveSelected,
    nestedDropFor,
    selectedDropIndex,
    selectedIndices,
    type SelectionDrop,
};
