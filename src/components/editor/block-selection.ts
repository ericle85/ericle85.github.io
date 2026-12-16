import { type Editor, Extension } from "@tiptap/core";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { posOfIndex } from "../drag-handle/drag-handle-moves";

const SELECTION_KEY = new PluginKey<Set<number>>("blockSelection");
const DRAGGING_KEY = new PluginKey<Set<number>>("blockDragging");

function blockPositions(doc: PMNode): number[] {
    const positions: number[] = [];
    let pos = 0;
    for (const child of doc.children) {
        positions.push(pos);
        pos += child.nodeSize;
    }
    return positions;
}

function blockDecorations(state: EditorState, indices: Set<number>, className: string): Decoration[] {
    const positions = blockPositions(state.doc);
    return state.doc.children.flatMap((child, i) => {
        if (!indices.has(i)) {
            return [];
        }
        const pos = positions[i]!;
        return [Decoration.node(pos, pos + child.nodeSize, { class: className })];
    });
}

function decorationSet(state: EditorState, key: PluginKey<Set<number>>, className: string): DecorationSet {
    const indices = key.getState(state);
    if (!indices || indices.size === 0) {
        return DecorationSet.empty;
    }
    return DecorationSet.create(state.doc, blockDecorations(state, indices, className));
}

function nextBlockIndices(tr: Transaction, old: Set<number>, key: PluginKey<Set<number>>): Set<number> {
    if (tr.docChanged) {
        return new Set();
    }
    const meta = tr.getMeta(key);
    if (meta instanceof Set) {
        return meta as Set<number>;
    }
    return old;
}

function blockPlugin(key: PluginKey<Set<number>>, className: string): Plugin<Set<number>> {
    return new Plugin({
        key,
        state: { init: () => new Set<number>(), apply: (tr, old) => nextBlockIndices(tr, old, key) },
        props: { decorations: (state) => decorationSet(state, key, className) },
    });
}

const BlockSelection = Extension.create({
    name: "blockSelection",
    addProseMirrorPlugins() {
        return [blockPlugin(SELECTION_KEY, "selected-block"), blockPlugin(DRAGGING_KEY, "dragging")];
    },
});

function blockEls(editor: Editor): HTMLElement[] {
    return [...editor.view.dom.children] as HTMLElement[];
}

function selectedIndices(editor: Editor): number[] {
    const selected = SELECTION_KEY.getState(editor.state);
    if (!selected) {
        return [];
    }
    return [...selected].sort((a, b) => a - b);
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

function markSelected(editor: Editor, indices: number[]): void {
    const next = [...indices].sort((a, b) => a - b);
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

function selectAllBlocks(editor: Editor, event: KeyboardEvent): boolean {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "a") {
        return false;
    }
    const { target } = event;
    const root = editor.view.dom;
    if (
        target instanceof HTMLElement &&
        target !== root &&
        target.closest("input, textarea, select, [contenteditable]")
    ) {
        return false;
    }
    const { doc, selection } = editor.state;
    if (!selection.empty) {
        editor.commands.setTextSelection(selection.from);
    }
    if (target !== root) {
        root.ownerDocument.getSelection()?.removeAllRanges();
    }
    markSelected(
        editor,
        doc.children.map((_, index) => index),
    );
    return true;
}

function deleteSelected(editor: Editor): boolean {
    const indices = selectedIndices(editor);
    if (indices.length === 0) {
        return false;
    }
    editor.commands.command(({ tr, dispatch }) => {
        for (let r = indices.length - 1; r >= 0; r -= 1) {
            const i = indices[r]!;
            const pos = posOfIndex(tr.doc, i);
            tr.delete(pos, pos + tr.doc.child(i).nodeSize);
        }
        if (tr.doc.childCount === 0) {
            tr.insert(0, tr.doc.type.schema.nodes.paragraph!.create());
        }
        const anchor = posOfIndex(tr.doc, Math.min(indices[0] ?? 0, tr.doc.childCount));
        tr.setSelection(TextSelection.near(tr.doc.resolve(anchor)));
        dispatch?.(tr);
        return true;
    });
    editor.commands.focus();
    return true;
}

function handleBlockSelectionKey(editor: Editor, event: KeyboardEvent): void {
    const deletes = event.key === "Backspace" || event.key === "Delete";
    if (selectAllBlocks(editor, event) || (deletes && deleteSelected(editor))) {
        event.preventDefault();
        event.stopPropagation();
    }
}

function selectedDropIndex(indices: number[], slot: number): number | null {
    const insertAt = slot - indices.filter((index) => index < slot).length;
    if (indices.every((index, rank) => index === insertAt + rank)) {
        return null;
    }
    return insertAt;
}

function moveSelected(editor: Editor, slot: number): number[] {
    const indices = selectedIndices(editor);
    const insertAt = selectedDropIndex(indices, slot);
    if (insertAt === null) {
        return indices;
    }
    editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta("skipTrailingNode", true);
        const nodes = indices.map((i) => tr.doc.child(i));
        for (let r = indices.length - 1; r >= 0; r -= 1) {
            const i = indices[r]!;
            const pos = posOfIndex(tr.doc, i);
            tr.delete(pos, pos + tr.doc.child(i).nodeSize);
        }
        const pos = posOfIndex(tr.doc, Math.min(insertAt, tr.doc.childCount));
        tr.insert(pos, Fragment.fromArray(nodes));
        dispatch?.(tr);
        return true;
    });
    return indices.map((_, rank) => insertAt + rank);
}

export {
    BlockSelection,
    blockEls,
    clearDragging,
    clearSelection,
    handleBlockSelectionKey,
    markDragging,
    markSelected,
    moveSelected,
    selectedDropIndex,
    selectedIndices,
};
