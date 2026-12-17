import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { type EditorState, type Transaction, Plugin, PluginKey } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { Divider } from "../components/blocks/divider";
import { Header } from "../components/blocks/header";
import { isListType, ListItem } from "../components/blocks/list";
import { Subpage } from "../components/blocks/subpage";
import { Text } from "../components/blocks/text";
import { BlockSelection } from "../components/editor/block-selection-plugin";

interface ListMergeContext {
    tr: Transaction;
    doc: PMNode;
    end: number;
    node: PMNode;
    index: number;
}

function mergeAdjacentListAt(context: ListMergeContext): number {
    const { tr, doc, end, node, index } = context;
    const pos = end - node.nodeSize;
    if (index > 0 && isListType(node.type.name) && doc.child(index - 1).type === node.type) {
        tr.join(pos);
    }
    return pos;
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

const mergeAdjacentLists = Extension.create({
    name: "mergeAdjacentLists",
    addProseMirrorPlugins() {
        return [new Plugin({ key: new PluginKey("mergeAdjacentLists"), appendTransaction: appendMergeTransaction })];
    },
});

const baseExtensions = [
    StarterKit.configure({
        paragraph: false,
        heading: false,
        listItem: false,
        horizontalRule: false,
        trailingNode: { notAfter: ["heading"] },
        gapcursor: false,
    }),
    Text,
    Header,
    ListItem,
    Divider,
    Subpage,
    mergeAdjacentLists,
    BlockSelection,
];

export { mergeAdjacentLists, baseExtensions };
