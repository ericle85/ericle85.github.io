import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { isListType } from "./types";

interface ListMergeContext {
    tr: Transaction;
    doc: PMNode;
    end: number;
    node: PMNode;
    index: number;
}

function mergeAdjacentListAt(context: ListMergeContext): number {
    const { tr, doc, end, node, index } = context;
    const position = end - node.nodeSize;
    if (index > 0 && isListType(node.type.name) && doc.child(index - 1).type === node.type) {
        tr.join(position);
    }
    return position;
}

function appendMergeTransaction(
    _transactions: readonly Transaction[],
    oldState: EditorState,
    newState: EditorState,
): Transaction | null {
    if (newState.doc.nodeSize >= oldState.doc.nodeSize) {
        return null;
    }
    const { doc, tr } = newState;
    doc.children.reduceRight(
        (end, node, index) => mergeAdjacentListAt({ tr, doc, end, node, index }),
        doc.content.size,
    );
    if (tr.docChanged) {
        return tr;
    }
    return null;
}

function mergePlugin(): Plugin {
    return new Plugin({ key: new PluginKey("mergeAdjacentLists"), appendTransaction: appendMergeTransaction });
}

const mergeAdjacentLists = Extension.create({
    name: "mergeAdjacentLists",
    addProseMirrorPlugins() {
        return [mergePlugin()];
    },
});

export { mergeAdjacentLists };
