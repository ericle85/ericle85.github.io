import type { Editor } from "@tiptap/core";
import { Fragment, type NodeType, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";

const LIST_TYPES = new Set(["bulletList", "orderedList"]);

interface MoveListItemOptions {
    editor: Editor;
    fromPos: number;
    targetPos: number;
    after: boolean;
}

interface SplitListAtOptions {
    editor: Editor;
    listDocIndex: number;
    splitPos: number;
    blockFrom: number;
}

interface SourceList {
    pos: number;
    empties: boolean;
    type: NodeType;
}

interface SourceRemoval {
    fromPos: number;
    size: number;
    source: SourceList;
}

function isListType(name: string): boolean {
    return LIST_TYPES.has(name);
}

function posOfIndex(doc: PMNode, index: number): number {
    return doc.children.slice(0, index).reduce((sum, child) => sum + child.nodeSize, 0);
}

function childAt(doc: PMNode, index: number): PMNode | null {
    if (index < 0 || index >= doc.childCount) {
        return null;
    }
    return doc.child(index);
}

function listSpanOf(child: PMNode, scan: number, fromPos: number): SourceList | null {
    if (scan >= fromPos || fromPos >= scan + child.nodeSize || !isListType(child.type.name)) {
        return null;
    }
    return { pos: scan, empties: child.childCount === 1, type: child.type };
}

function sourceListOf(doc: PMNode, fromPos: number): SourceList | null {
    let scan = 0;
    const spans = doc.children.map((child) => {
        const span = listSpanOf(child, scan, fromPos);
        scan += child.nodeSize;
        return span;
    });
    return spans.find((span) => span !== null) ?? null;
}

function mergedInsertAt(insertAt: number, leftPos: number): number {
    if (insertAt > leftPos) {
        return insertAt - 2;
    }
    return insertAt;
}

function commitMove(editor: Editor, mutate: (tr: Transaction) => number): boolean {
    editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta("skipTrailingNode", true);
        const anchor = mutate(tr);
        const target = tr.doc.resolve(Math.min(anchor + 1, tr.doc.content.size));
        tr.setSelection(TextSelection.near(target));
        dispatch?.(tr);
        return true;
    });
    return true;
}

function removeFromSource(tr: Transaction, removal: SourceRemoval): void {
    tr.delete(removal.fromPos, removal.fromPos + removal.size);
    if (removal.source.empties) {
        tr.delete(removal.source.pos, removal.source.pos + 2);
    }
}

function moveBlock(editor: Editor, from: number, to: number): boolean {
    const { doc } = editor.state;
    if (from < 0 || from >= doc.childCount) {
        return false;
    }
    if (to < 0 || to > doc.childCount) {
        return false;
    }
    if (to === from || to === from + 1) {
        return false;
    }
    const pos = posOfIndex(doc, from);
    const size = doc.child(from).nodeSize;
    let insertAt = posOfIndex(doc, to);
    if (to > from) {
        insertAt -= size;
    }
    const node = doc.child(from);
    return commitMove(editor, (tr) => {
        tr.delete(pos, pos + size);
        tr.insert(insertAt, node);
        return insertAt;
    });
}

function moveBlockMergingLists(editor: Editor, from: number, to: number): boolean {
    const { doc } = editor.state;
    if (from < 0 || from >= doc.childCount) {
        return false;
    }
    if (to < 0 || to > doc.childCount) {
        return false;
    }
    if (to === from || to === from + 1) {
        return false;
    }
    const left = childAt(doc, from - 1);
    const right = childAt(doc, from + 1);
    if (!left || !right || !isListType(left.type.name) || left.type.name !== right.type.name) {
        return moveBlock(editor, from, to);
    }
    const size = doc.child(from).nodeSize;
    let insertAt = posOfIndex(doc, to);
    if (to > from) {
        insertAt -= size;
    }
    const leftPos = posOfIndex(doc, from - 1);
    const items = [...left.children, ...right.children];
    const merged = left.type.create(left.attrs, items);
    const node = doc.child(from);
    const insertPos = mergedInsertAt(insertAt, leftPos);
    return commitMove(editor, (tr) => {
        tr.replaceWith(leftPos, leftPos + left.nodeSize + size + right.nodeSize, Fragment.fromArray([merged]));
        tr.insert(insertPos, node);
        return insertPos;
    });
}

function moveListItem(options: MoveListItemOptions): boolean {
    const { editor, fromPos, targetPos, after } = options;
    const { doc } = editor.state;
    const node = doc.nodeAt(fromPos);
    const target = doc.nodeAt(targetPos);
    if (node?.type.name !== "listItem" || target?.type.name !== "listItem") {
        return false;
    }
    const size = node.nodeSize;
    const source = sourceListOf(doc, fromPos);
    if (!source) {
        return false;
    }
    let insertAt = targetPos;
    if (after) {
        insertAt += target.nodeSize;
    }
    if (insertAt > fromPos) {
        insertAt -= size;
    }
    if (source.empties && insertAt > source.pos) {
        insertAt -= 2;
    }
    return commitMove(editor, (tr) => {
        removeFromSource(tr, { fromPos, size, source });
        tr.insert(insertAt, node);
        return insertAt;
    });
}

function moveListItemToNewList(editor: Editor, fromPos: number, targetIndex: number): boolean {
    const { doc } = editor.state;
    const node = doc.nodeAt(fromPos);
    if (node?.type.name !== "listItem") {
        return false;
    }
    const size = node.nodeSize;
    const source = sourceListOf(doc, fromPos);
    if (!source) {
        return false;
    }
    const targetPos = posOfIndex(doc, Math.min(targetIndex, doc.childCount));
    let insertAt = targetPos;
    if (targetPos > fromPos) {
        insertAt -= size;
    }
    if (source.empties && targetPos > source.pos) {
        insertAt -= 2;
    }
    const newList = source.type.create(null, [node]);
    return commitMove(editor, (tr) => {
        removeFromSource(tr, { fromPos, size, source });
        tr.insert(insertAt, newList);
        return insertAt;
    });
}

function splitIndexOf(list: PMNode, listPos: number, splitPos: number): number {
    const offsets: number[] = [];
    let offset = 0;
    for (const item of list.children) {
        offsets.push(listPos + 1 + offset);
        offset += item.nodeSize;
    }
    return offsets.filter((itemOffset) => itemOffset < splitPos).length;
}

function splitInsertAt(blockPos: number, blockSize: number, listPos: number): number {
    if (blockPos < listPos) {
        return listPos - blockSize;
    }
    return listPos;
}

function splitListAt(options: SplitListAtOptions): boolean {
    const { editor, listDocIndex, splitPos, blockFrom } = options;
    const { doc } = editor.state;
    if (listDocIndex < 0 || listDocIndex >= doc.childCount) {
        return false;
    }
    if (blockFrom < 0 || blockFrom >= doc.childCount) {
        return false;
    }
    if (listDocIndex === blockFrom) {
        return false;
    }
    const list = doc.child(listDocIndex);
    const blockNode = doc.child(blockFrom);
    if (!isListType(list.type.name) || isListType(blockNode.type.name)) {
        return false;
    }
    const listPos = posOfIndex(doc, listDocIndex);
    const splitIndex = splitIndexOf(list, listPos, splitPos);
    if (splitIndex <= 0 || splitIndex >= list.childCount) {
        return false;
    }
    const blockSize = blockNode.nodeSize;
    const blockPos = posOfIndex(doc, blockFrom);
    const listSize = list.nodeSize;
    const firstHalf = list.type.create(list.attrs, list.children.slice(0, splitIndex));
    const secondHalf = list.type.create(list.attrs, list.children.slice(splitIndex));
    return commitMove(editor, (tr) => {
        tr.delete(blockPos, blockPos + blockSize);
        const insertAt = splitInsertAt(blockPos, blockSize, listPos);
        tr.replaceWith(insertAt, insertAt + listSize, Fragment.fromArray([firstHalf, blockNode, secondHalf]));
        return insertAt + firstHalf.nodeSize;
    });
}

export { isListType, moveBlock, moveBlockMergingLists, moveListItem, moveListItemToNewList, posOfIndex, splitListAt };
