import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { isListType } from "../blocks/list";
import { moveRows } from "../editor/selection-row-moves";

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

interface ReorderStep {
    fromPos: number;
    targetPos: number;
    node: PMNode;
    mergeAdjacentLists: boolean;
}

function insertReorderedBlock(tr: Transaction, step: ReorderStep): number {
    if (step.mergeAdjacentLists) {
        tr.join(tr.mapping.map(step.fromPos));
    }
    const at = tr.mapping.map(step.targetPos);
    tr.insert(at, step.node);
    return at + 1;
}

function listsShouldMerge(doc: PMNode, from: number, mergeLists: boolean): boolean {
    if (!mergeLists || from <= 0 || from + 1 >= doc.childCount) {
        return false;
    }
    const left = doc.child(from - 1);
    const right = doc.child(from + 1);
    return right.type === left.type && isListType(left.type.name);
}

function reorderBlock(editor: Editor, { from, to }: { from: number; to: number }, mergeLists: boolean): boolean {
    const { doc } = editor.state;
    if (from < 0 || from >= doc.childCount || to < 0 || to > doc.childCount || to === from || to === from + 1) {
        return false;
    }
    const step: ReorderStep = {
        fromPos: posOfIndex(doc, from),
        targetPos: posOfIndex(doc, to),
        node: doc.child(from),
        mergeAdjacentLists: listsShouldMerge(doc, from, mergeLists),
    };
    return moveRows(editor, [step.fromPos], (tr) => insertReorderedBlock(tr, step));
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
