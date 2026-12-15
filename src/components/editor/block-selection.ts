import { type Editor, Extension } from "@tiptap/core";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { posOfIndex } from "../drag-handle/drag-handle-moves";

const SELECTION_KEY = new PluginKey("blockSelection");

function blockPositions(doc: PMNode): number[] {
    const positions: number[] = [];
    let pos = 0;
    for (const child of doc.children) {
        positions.push(pos);
        pos += child.nodeSize;
    }
    return positions;
}

function selectedDecorations(state: EditorState, selected: Set<number>): Decoration[] {
    const positions = blockPositions(state.doc);
    return state.doc.children.flatMap((child, i) => {
        if (!selected.has(i)) {
            return [];
        }
        const pos = positions[i]!;
        return [Decoration.node(pos, pos + child.nodeSize, { class: "selected-block" })];
    });
}

function decorationSet(state: EditorState): DecorationSet {
    const selected = SELECTION_KEY.getState(state);
    if (!selected || selected.size === 0) {
        return DecorationSet.empty;
    }
    return DecorationSet.create(state.doc, selectedDecorations(state, selected));
}

const blockSelectionPlugin = new Plugin<Set<number>>({
    key: SELECTION_KEY,
    state: {
        init: () => new Set<number>(),
        apply: (tr, old) => {
            if (tr.docChanged) {
                return new Set<number>();
            }
            const meta = tr.getMeta(SELECTION_KEY);
            if (meta instanceof Set) {
                return meta as Set<number>;
            }
            return old;
        },
    },
    props: {
        decorations: (state) => decorationSet(state),
    },
});

const BlockSelection = Extension.create({
    name: "blockSelection",
    addProseMirrorPlugins() {
        return [blockSelectionPlugin];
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

function setSelection(editor: Editor, indices: number[]): void {
    editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta(SELECTION_KEY, new Set(indices));
        dispatch?.(tr);
        return true;
    });
}

function markSelected(editor: Editor, indices: number[]): void {
    const next = [...indices].sort((a, b) => a - b);
    if (sameIndices(selectedIndices(editor), next)) {
        return;
    }
    setSelection(editor, next);
}

function clearSelection(editor: Editor): void {
    if (selectedIndices(editor).length === 0) {
        return;
    }
    setSelection(editor, []);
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

function moveSelected(editor: Editor, indices: number[], slot: number): number[] {
    const valid = indices.filter((i) => i < editor.state.doc.childCount);
    if (valid.length === 0) {
        return [];
    }
    const insertAt = slot - valid.filter((s) => s < slot).length;
    editor.commands.command(({ tr, dispatch }) => {
        const nodes = valid.map((i) => tr.doc.child(i));
        for (let r = valid.length - 1; r >= 0; r -= 1) {
            const i = valid[r]!;
            const pos = posOfIndex(tr.doc, i);
            tr.delete(pos, pos + tr.doc.child(i).nodeSize);
        }
        const pos = posOfIndex(tr.doc, Math.min(insertAt, tr.doc.childCount));
        tr.insert(pos, Fragment.fromArray(nodes));
        dispatch?.(tr);
        return true;
    });
    return valid.map((_, rank) => insertAt + rank);
}

export { BlockSelection, blockEls, clearSelection, deleteSelected, markSelected, moveSelected, selectedIndices };
