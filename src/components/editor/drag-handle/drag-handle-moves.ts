import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { isListType } from "../blocks/defined-blocks/list/types";
import { childPosition } from "../blocks/block-operations";
import { moveRows } from "../selection/selection-row-moves";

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
    const target = childPosition(doc, targetIndex);
    return moveRows(editor, [fromPos], (tr) => {
        const at = tr.mapping.map(target);
        tr.insert(at, parent.type.create(null, node));
        return at + 1;
    });
}

function itemStarts(list: PMNode, start: number): number[] {
    const starts: number[] = [];
    let boundary = start;
    for (const child of list.children) {
        starts.push(boundary);
        boundary += child.nodeSize;
    }
    return starts;
}

function itemBoundary(list: PMNode, pos: number, target: number): number {
    return itemStarts(list, pos).find((start) => start >= target) ?? -1;
}

function splitListAt({ editor, listDocIndex, splitPos, blockFrom }: SplitListAtOptions): boolean {
    const { doc } = editor.state;
    const list = doc.maybeChild(listDocIndex);
    const block = doc.maybeChild(blockFrom);
    if (!list || !block || !isListType(list.type.name) || isListType(block.type.name)) {
        return false;
    }
    const start = childPosition(doc, listDocIndex) + 1;
    const boundary = itemBoundary(list, start, splitPos);
    if (boundary <= start) {
        return false;
    }
    return moveRows(editor, [childPosition(doc, blockFrom)], (tr) => {
        const at = tr.mapping.map(boundary);
        tr.split(at);
        tr.insert(at + 1, block);
        return at + 2;
    });
}

export { moveBlock, moveBlockMergingLists } from "../blocks/block-operations";
export { moveListItem, moveListItemToNewList, splitListAt };
