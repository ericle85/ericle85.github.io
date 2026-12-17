import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode, NodeType, ResolvedPos } from "@tiptap/pm/model";
import { type EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { isListType } from "../blocks/list";

function isCurrentTextblockEmpty(editor: Editor): boolean {
    return editor.state.selection.$from.parent.content.size === 0;
}

function insertBlockBelowCurrent(editor: Editor, node: ProseMirrorNode): void {
    const { state } = editor;
    const { $from } = state.selection;
    const pos = $from.after($from.depth);
    const tr = state.tr.insert(pos, node);
    if (node.isTextblock) {
        tr.setSelection(TextSelection.create(tr.doc, pos + 1));
    } else {
        const afterPos = pos + node.nodeSize;
        tr.insert(afterPos, state.schema.nodes.paragraph!.create());
        tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1), 1));
    }
    editor.view.dispatch(tr);
}

interface ListSplitContext {
    listDepth: number;
    itemDepth: number;
}

function findListSplitContext($from: ResolvedPos): ListSplitContext | null {
    const itemDepth = $from.depth - 1;
    if ($from.node(itemDepth).type.name !== "listItem") {
        return null;
    }
    const listDepth = itemDepth - 1;
    if (!isListType($from.node(listDepth).type.name)) {
        return null;
    }
    return { listDepth, itemDepth };
}

function ensureParagraphAfter(state: EditorState, tr: Transaction, pos: number): void {
    if (tr.doc.nodeAt(pos)?.type.name !== "paragraph") {
        tr.insert(pos, state.schema.nodes.paragraph!.create());
    }
}

function insertDividerSplittingList(editor: Editor, dividerType: NodeType, listSplit: ListSplitContext): void {
    const { state } = editor;
    const { $from } = state.selection;
    const listPos = $from.before(listSplit.listDepth);
    const listNode = $from.node(listSplit.listDepth);
    const itemEnd = $from.after(listSplit.itemDepth);
    const contentEnd = listPos + listNode.nodeSize - 1;
    const { tr } = state;
    if (itemEnd < contentEnd) {
        const slice = state.doc.slice(itemEnd, contentEnd);
        tr.delete(itemEnd, contentEnd);
        const afterList = itemEnd + 1;
        const divider = dividerType.create();
        tr.insert(afterList, divider);
        tr.insert(afterList + divider.nodeSize, listNode.type.create(null, slice.content));
        tr.setSelection(TextSelection.near(tr.doc.resolve(afterList + divider.nodeSize + 3)));
    } else {
        const listEnd = listPos + listNode.nodeSize;
        const divider = dividerType.create();
        tr.insert(listEnd, divider);
        const afterDivider = listEnd + divider.nodeSize;
        ensureParagraphAfter(state, tr, afterDivider);
        tr.setSelection(TextSelection.near(tr.doc.resolve(afterDivider + 1)));
    }
    editor.view.dispatch(tr);
}

function insertDividerBelow(editor: Editor, dividerType: NodeType): void {
    const listSplit = findListSplitContext(editor.state.selection.$from);
    if (listSplit) {
        insertDividerSplittingList(editor, dividerType, listSplit);
        return;
    }
    insertBlockBelowCurrent(editor, dividerType.create());
}

function insertListBelowCurrent(editor: Editor, listName: "bulletList" | "orderedList"): void {
    const { schema } = editor.state;
    const list = schema.nodes[listName]!.create(null, [
        schema.nodes.listItem!.create(null, [schema.nodes.paragraph!.create()]),
    ]);
    insertBlockBelowCurrent(editor, list);
}

export {
    findListSplitContext,
    insertBlockBelowCurrent,
    insertDividerBelow,
    insertDividerSplittingList,
    insertListBelowCurrent,
    isCurrentTextblockEmpty,
};
export type { ListSplitContext };
