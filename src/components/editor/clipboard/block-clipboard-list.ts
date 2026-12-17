import type { Editor } from "@tiptap/core";
import { Fragment, type Node as PMNode, type ResolvedPos } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { isListType } from "../blocks/defined-blocks/list/types";

interface ListContext {
    list: PMNode;
    listPos: number;
    itemEnd: number;
    itemIndex: number;
}

interface MergedList {
    nodes: PMNode[];
    targetOffset: number;
}

function listItemPositions(list: PMNode, listPos: number): number[] {
    const positions: number[] = [];
    let offset = 0;
    for (const child of list.children) {
        positions.push(listPos + 1 + offset);
        offset += child.nodeSize;
    }
    return positions;
}

function listContextAt($from: ResolvedPos, depth: number): ListContext | null {
    const list = $from.node(depth - 1);
    if (!isListType(list.type.name)) {
        return null;
    }
    const listPos = $from.before(depth - 1);
    const itemIndex = listItemPositions(list, listPos).indexOf($from.before(depth));
    if (itemIndex === -1) {
        return null;
    }
    return { list, listPos, itemEnd: $from.after(depth), itemIndex };
}

function currentListContext(editor: Editor): ListContext | null {
    const { $from } = editor.state.selection;
    const { depth: fromDepth } = $from;
    const depths = Array.from({ length: fromDepth }, (_, index) => fromDepth - index);
    const depth = depths.find((candidate) => $from.node(candidate).type.name === "listItem") ?? -1;
    if (depth <= 0) {
        return null;
    }
    return listContextAt($from, depth);
}

function sameListItems(nodes: PMNode[], listName: string): PMNode[] | null {
    const inSameList = nodes.every((node) => isListType(node.type.name) && node.type.name === listName);
    if (!inSameList) {
        return null;
    }
    return nodes.flatMap((node) => [...node.children]);
}

function canWrapInListItem(node: PMNode): boolean {
    return !isListType(node.type.name) && node.type.name !== "horizontalRule";
}

function wrapInListItems(editor: Editor, nodes: PMNode[]): PMNode[] | null {
    const listItemType = editor.schema.nodes.listItem;
    if (!listItemType || !nodes.every(canWrapInListItem)) {
        return null;
    }
    return nodes.map((node) => listItemType.create(null, [node]));
}

function caretBias(node: PMNode): -1 | 1 {
    let current = node;
    while (!current.isTextblock && current.childCount > 0) {
        current = current.lastChild!;
    }
    const endsInPageItem =
        current.type.name === "subpage" && (node.type.name === "listItem" || isListType(node.type.name));
    if (current.isTextblock || endsInPageItem) {
        return -1;
    }
    return 1;
}

function placeCaret(tr: Transaction, pos: number, last: PMNode): void {
    tr.setSelection(TextSelection.near(tr.doc.resolve(pos), caretBias(last)));
}

function insertListItems(editor: Editor, context: ListContext, items: PMNode[]): void {
    const fragment = Fragment.fromArray(items);
    editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta("skipTrailingNode", true);
        tr.insert(context.itemEnd, fragment);
        placeCaret(tr, context.itemEnd + fragment.size, items.at(-1)!);
        dispatch?.(tr);
        return true;
    });
    editor.commands.focus();
}

function canMergeParts(previous: PMNode, current: PMNode): boolean {
    return isListType(previous.type.name) && previous.type.name === current.type.name;
}

function partOffsetShift(index: number, targetIndex: number): number {
    if (index < targetIndex) {
        return 2;
    }
    if (index === targetIndex) {
        return 1;
    }
    return 0;
}

function mergePartAt(parts: PMNode[], index: number, targetIndex: number): number {
    const previous = parts[index - 1]!;
    const current = parts[index]!;
    const merged = previous.type.create(previous.attrs, [...previous.children, ...current.children]);
    parts.splice(index - 1, 2, merged);
    if (index < targetIndex) {
        return targetIndex - 1;
    }
    return targetIndex;
}

interface MergeStep {
    index: number;
    targetIndex: number;
    targetOffset: number;
}

function mergeAtStep(nodes: PMNode[], step: MergeStep): MergeStep {
    const previous = nodes[step.index - 1]!;
    const current = nodes[step.index]!;
    if (!canMergeParts(previous, current)) {
        return { ...step, index: step.index + 1 };
    }
    const targetOffset = step.targetOffset - partOffsetShift(step.index, step.targetIndex);
    const targetIndex = mergePartAt(nodes, step.index, step.targetIndex);
    return { index: step.index, targetIndex, targetOffset };
}

function mergeAdjacentParts(parts: PMNode[], targetIndex: number): MergedList {
    const nodes = [...parts];
    const targetOffset = parts.slice(0, targetIndex).reduce((sum, node) => sum + node.nodeSize, 0);
    let step: MergeStep = { index: 1, targetIndex, targetOffset };
    while (step.index < nodes.length) {
        step = mergeAtStep(nodes, step);
    }
    return { nodes, targetOffset: step.targetOffset };
}

function afterListOf(context: ListContext, items: PMNode[]): PMNode | null {
    if (items.length === 0) {
        return null;
    }
    return context.list.type.create(context.list.attrs, items);
}

function listParts(context: ListContext, nodes: PMNode[]): PMNode[] {
    const { children, type, attrs } = context.list;
    const before = type.create(attrs, children.slice(0, context.itemIndex + 1));
    const after = afterListOf(context, children.slice(context.itemIndex + 1));
    const parts = [before, ...nodes];
    if (after) {
        parts.push(after);
    }
    return parts;
}

function insertSplitList(editor: Editor, context: ListContext, nodes: PMNode[]): void {
    editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta("skipTrailingNode", true);
        const parts = listParts(context, nodes);
        const merged = mergeAdjacentParts(parts, nodes.length);
        tr.replaceWith(context.listPos, context.listPos + context.list.nodeSize, Fragment.fromArray(merged.nodes));
        placeCaret(tr, context.listPos + merged.targetOffset, nodes.at(-1)!);
        dispatch?.(tr);
        return true;
    });
    editor.commands.focus();
}

function insertInList(editor: Editor, fragment: Fragment): boolean {
    const context = currentListContext(editor);
    if (!context) {
        return false;
    }
    const nodes = [...fragment.content];
    const sameItems = sameListItems(nodes, context.list.type.name);
    if (sameItems) {
        insertListItems(editor, context, sameItems);
        return true;
    }
    const wrappedItems = wrapInListItems(editor, nodes);
    if (wrappedItems) {
        insertListItems(editor, context, wrappedItems);
        return true;
    }
    insertSplitList(editor, context, nodes);
    return true;
}

export { insertInList };
