import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { isListType } from "../blocks/list";
import { moveRows } from "../editor/selection-rows";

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

function posOfIndex(doc: PMNode, index: number): number {
    return doc.children.slice(0, index).reduce((sum, child) => sum + child.nodeSize, 0);
}

function reorderBlock(editor: Editor, { from, to }: { from: number; to: number }, mergeLists: boolean): boolean {
    const { doc } = editor.state;
    if (from < 0 || from >= doc.childCount || to < 0 || to > doc.childCount || to === from || to === from + 1) {
        return false;
    }
    const pos = posOfIndex(doc, from);
    const target = posOfIndex(doc, to);
    const node = doc.child(from);
    const left = doc.maybeChild(from - 1);
    const right = doc.maybeChild(from + 1);
    return moveRows(editor, [pos], (tr) => {
        if (mergeLists && left && right?.type === left.type && isListType(left.type.name)) {
            tr.join(tr.mapping.map(pos));
        }
        const at = tr.mapping.map(target);
        tr.insert(at, node);
        return at + 1;
    });
}

function moveBlock(editor: Editor, from: number, to: number): boolean {
    return reorderBlock(editor, { from, to }, false);
}

function moveBlockMergingLists(editor: Editor, from: number, to: number): boolean {
    return reorderBlock(editor, { from, to }, true);
}

function moveListItem({ editor, fromPos, targetPos, after }: MoveListItemOptions): boolean {
    const { doc } = editor.state;
    const node = doc.nodeAt(fromPos);
    const target = doc.nodeAt(targetPos);
    if (node?.type.name !== "listItem" || target?.type.name !== "listItem" || fromPos === targetPos) {
        return false;
    }
    const targetList = doc.resolve(targetPos).parent;
    if (doc.resolve(fromPos).parent.type !== targetList.type || !isListType(targetList.type.name)) {
        return false;
    }
    let boundary = targetPos;
    if (after) {
        boundary += target.nodeSize;
    }
    return moveRows(editor, [fromPos], (tr) => {
        const at = tr.mapping.map(boundary);
        tr.insert(at, node);
        return at + 1;
    });
}

function moveListItemToNewList(editor: Editor, fromPos: number, targetIndex: number): boolean {
    const { doc } = editor.state;
    const node = doc.nodeAt(fromPos);
    if (node?.type.name !== "listItem" || targetIndex < 0) {
        return false;
    }
    const { parent } = doc.resolve(fromPos);
    if (!isListType(parent.type.name)) {
        return false;
    }
    const target = posOfIndex(doc, targetIndex);
    return moveRows(editor, [fromPos], (tr) => {
        const at = tr.mapping.map(target);
        tr.insert(at, parent.type.create(null, node));
        return at + 1;
    });
}

function itemBoundary(list: PMNode, pos: number, target: number): number {
    let boundary = pos;
    const item = list.children.find((child) => {
        if (boundary >= target) {
            return true;
        }
        boundary += child.nodeSize;
        return false;
    });
    if (!item) {
        return -1;
    }
    return boundary;
}

function splitListAt({ editor, listDocIndex, splitPos, blockFrom }: SplitListAtOptions): boolean {
    const { doc } = editor.state;
    const list = doc.maybeChild(listDocIndex);
    const block = doc.maybeChild(blockFrom);
    if (!list || !block || !isListType(list.type.name) || isListType(block.type.name)) {
        return false;
    }
    const start = posOfIndex(doc, listDocIndex) + 1;
    const boundary = itemBoundary(list, start, splitPos);
    if (boundary <= start) {
        return false;
    }
    return moveRows(editor, [posOfIndex(doc, blockFrom)], (tr) => {
        const at = tr.mapping.map(boundary);
        tr.split(at);
        tr.insert(at + 1, block);
        return at + 2;
    });
}

export { moveBlock, moveBlockMergingLists, moveListItem, moveListItemToNewList, splitListAt };
