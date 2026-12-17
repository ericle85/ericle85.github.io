import { type Editor, Extension } from "@tiptap/core";
import {
    NodeSelection,
    Plugin,
    PluginKey,
    Selection,
    TextSelection,
    type EditorState,
    type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { unitDescriptors } from "../drag-handle/drag-handle-drop";
import {
    canDropNested,
    dragRowIndices,
    insertNested,
    insertRows,
    nestedDropAt,
    type NestedDrop,
    removeRows,
    selectedRows,
    selectionRows,
} from "./selection-rows";

const SELECTION_KEY = new PluginKey<Set<number>>("blockSelection");
const DRAGGING_KEY = new PluginKey<Set<number>>("blockDragging");

function blockDecorations(state: EditorState, indices: Set<number>, className: string): Decoration[] {
    return selectedRows(selectionRows(state.doc), [...indices]).map(({ pos, node }) =>
        Decoration.node(pos, pos + node.nodeSize, { class: className }),
    );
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

const cursorBlockNames = new Set(["subpage", "horizontalRule"]);

function cursorBlock(state: EditorState): DecorationSet {
    const { selection } = state;
    if (!(selection instanceof NodeSelection) || !cursorBlockNames.has(selection.node.type.name)) {
        return DecorationSet.empty;
    }
    return DecorationSet.create(state.doc, [
        Decoration.node(selection.from, selection.to, { class: "selected-block" }),
    ]);
}

function hidePointer(editor: Editor): void {
    const doc = editor.view.dom.ownerDocument;
    const root = doc.documentElement;
    if (root.classList.contains("hide-cursor")) {
        return;
    }
    root.classList.add("hide-cursor");
    doc.addEventListener("mousemove", () => root.classList.remove("hide-cursor"), { once: true, capture: true });
}

function handleCursorArrow(editor: Editor, event: KeyboardEvent): boolean {
    if (event.isComposing || !event.key.startsWith("Arrow")) {
        return false;
    }
    hidePointer(editor);
    const { selection } = editor.state;
    return (
        event.key === "ArrowUp" &&
        !event.shiftKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        selection instanceof NodeSelection &&
        cursorBlockNames.has(selection.node.type.name) &&
        Selection.findFrom(selection.$from, -1) === null
    );
}

const BlockSelection = Extension.create({
    name: "blockSelection",
    addProseMirrorPlugins() {
        return [
            blockPlugin(SELECTION_KEY, "selected-block"),
            blockPlugin(DRAGGING_KEY, "dragging"),
            new Plugin({
                props: { decorations: cursorBlock, handleKeyDown: (_, event) => handleCursorArrow(this.editor, event) },
            }),
        ];
    },
});

function blockEls(editor: Editor): HTMLElement[] {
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

function deleteSelected(editor: Editor): boolean {
    const indices = selectedIndices(editor);
    if (indices.length === 0) {
        return false;
    }
    editor.commands.command(({ tr, dispatch }) => {
        const rows = selectedRows(selectionRows(tr.doc), indices);
        removeRows(tr, rows);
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
    const top = unitDescriptors(doc)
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
    editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta("skipTrailingNode", true);
        if (!drop.copy) {
            removeRows(tr, moving);
        }
        const anchor = (drop.nested && insertNested(tr, moving, drop.nested)) ?? insertRows(tr, moving, insertAt);
        tr.setSelection(TextSelection.near(tr.doc.resolve(anchor)));
        dispatch?.(tr);
        return true;
    });
    return selectionRows(editor.state.doc)
        .map(({ node }, index) => ({ node, index }))
        .filter(({ node }) => nodes.has(node))
        .map(({ index }) => index);
}

export {
    BlockSelection,
    blockEls,
    clearCaret,
    clearDragging,
    clearSelection,
    deleteSelected,
    dragIndices,
    hidePointer,
    markDragging,
    markSelected,
    moveSelected,
    nestedDropFor,
    selectedDropIndex,
    selectedIndices,
    type SelectionDrop,
};
