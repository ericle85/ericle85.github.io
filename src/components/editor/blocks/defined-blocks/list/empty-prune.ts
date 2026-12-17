import type { Node } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { isListType } from "./types";

function isEmptyListItem(node: Node): boolean {
    return node.type.name === "listItem" && node.childCount === 0;
}

function isEmptyList(node: Node): boolean {
    if (!isListType(node.type.name)) {
        return false;
    }
    return node.childCount === 0 || [...node.children].every(isEmptyListItem);
}

function noteEmptyRange(ranges: [number, number][], node: Node, position: number): void {
    if (isEmptyList(node) || isEmptyListItem(node)) {
        ranges.push([position, node.nodeSize]);
    }
}

function pruneEmptyLists(state: EditorState): Transaction | null {
    const { doc, tr } = state;
    const ranges: [number, number][] = [];
    doc.descendants((node, position) => {
        noteEmptyRange(ranges, node, position);
    });
    for (const [position, size] of ranges.sort((left, right) => right[0] - left[0])) {
        tr.delete(position, position + size);
    }
    if (!tr.docChanged) {
        return null;
    }
    return tr;
}

function emptyListPlugin(): Plugin {
    return new Plugin({
        key: new PluginKey("emptyListPrune"),
        appendTransaction: (_transactions, _oldState, newState) => pruneEmptyLists(newState),
    });
}

export { emptyListPlugin };
