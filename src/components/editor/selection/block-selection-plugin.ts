import { type Editor, Extension } from "@tiptap/core";
import { NodeSelection, Plugin, PluginKey, Selection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { blockPropertiesOf } from "../blocks/block-kit";
import { selectedRows, selectionRows } from "./selection-rows";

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

function isSelectableAtomBlock(node: PMNode): boolean {
    const properties = blockPropertiesOf(node);
    return Boolean(properties?.atom && properties.selectable);
}

function cursorBlock(state: EditorState): DecorationSet {
    const { selection } = state;
    if (!(selection instanceof NodeSelection) || !isSelectableAtomBlock(selection.node)) {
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
        isSelectableAtomBlock(selection.node) &&
        Selection.findFrom(selection.$from, -1) === null
    );
}

function cursorPlugin(editor: Editor): Plugin {
    const props = {
        decorations: cursorBlock,
        handleKeyDown: (_view: EditorView, event: KeyboardEvent) => handleCursorArrow(editor, event),
    };
    return new Plugin({ props });
}

function blockSelectionPlugins(editor: Editor): Plugin[] {
    return [blockPlugin(SELECTION_KEY, "selected-block"), blockPlugin(DRAGGING_KEY, "dragging"), cursorPlugin(editor)];
}

const BlockSelection = Extension.create({
    name: "blockSelection",
    addProseMirrorPlugins() {
        return blockSelectionPlugins(this.editor);
    },
});

export { BlockSelection, DRAGGING_KEY, SELECTION_KEY, hidePointer };
