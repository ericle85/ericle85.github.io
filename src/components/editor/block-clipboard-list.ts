import type { Editor } from "@tiptap/core";
import { Fragment, type Node as PMNode, type ResolvedPos } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { isListType } from "../blocks/list";

interface ListContext {
    list: PMNode;
    listPos: number;
    liEnd: number;
    index: number;
}

interface MergeState {
    nodes: PMNode[];
    index: number;
    targetOffset: number;
}

function itemOffsets(list: PMNode, listPos: number): number[] {
    const offsets: number[] = [];
    let offset = 0;
    for (const child of list.children) {
        offsets.push(listPos + 1 + offset);
        offset += child.nodeSize;
    }
    return offsets;
}

function listContextAt($from: ResolvedPos, depth: number): ListContext | null {
    const list = $from.node(depth - 1);
    if (!isListType(list.type.name)) {
        return null;
    }
    const listPos = $from.before(depth - 1);
    const index = itemOffsets(list, listPos).indexOf($from.before(depth));
    if (index === -1) {
        return null;
    }
    return { list, listPos, liEnd: $from.after(depth), index };
}

function listContext(editor: Editor): ListContext | null {
    const { $from } = editor.state.selection;
    const { depth: fromDepth } = $from;
    const depths = Array.from({ length: fromDepth }, (_, index) => fromDepth - index);
    const depth = depths.find((candidate) => $from.node(candidate).type.name === "listItem") ?? -1;
    if (depth <= 0) {
        return null;
    }
    return listContextAt($from, depth);
}

function isSameListType(node: PMNode, name: string): boolean {
    return isListType(node.type.name) && node.type.name === name;
}

function sameListItems(nodes: PMNode[], listName: string): PMNode[] | null {
    if (!nodes.every((node) => isSameListType(node, listName))) {
        return null;
    }
    return nodes.flatMap((node) => [...node.children]);
}

function isWrappable(node: PMNode): boolean {
    return !isListType(node.type.name) && node.type.name !== "horizontalRule";
}

function wrappedListItems(editor: Editor, nodes: PMNode[]): PMNode[] | null {
    const liType = editor.schema.nodes.listItem;
    if (!liType || !nodes.every(isWrappable)) {
        return null;
    }
    return nodes.map((node) => liType.create(null, [node]));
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
        tr.insert(context.liEnd, fragment);
        placeCaret(tr, context.liEnd + fragment.size, items.at(-1)!);
        dispatch?.(tr);
        return true;
    });
    editor.commands.focus();
}

function canMergeParts(previous: PMNode, current: PMNode): boolean {
    return isListType(previous.type.name) && previous.type.name === current.type.name;
}

function offsetDelta(i: number, index: number): number {
    if (i < index) {
        return 2;
    }
    if (i === index) {
        return 1;
    }
    return 0;
}

function nextIndex(i: number, index: number): number {
    if (i < index) {
        return index - 1;
    }
    return index;
}

function mergePartsAt(state: MergeState, i: number): MergeState {
    const { nodes, index, targetOffset } = state;
    const previous = nodes[i - 1]!;
    const current = nodes[i]!;
    const merged = previous.type.create(previous.attrs, [...previous.children, ...current.children]);
    nodes.splice(i - 1, 2, merged);
    return { nodes, index: nextIndex(i, index), targetOffset: targetOffset - offsetDelta(i, index) };
}

function mergeUntilStable(state: MergeState, i: number): { nodes: PMNode[]; targetOffset: number } {
    if (i >= state.nodes.length) {
        return { nodes: state.nodes, targetOffset: state.targetOffset };
    }
    if (!canMergeParts(state.nodes[i - 1]!, state.nodes[i]!)) {
        return mergeUntilStable(state, i + 1);
    }
    return mergeUntilStable(mergePartsAt(state, i), i);
}

function mergeListParts(parts: PMNode[], targetIndex: number): { nodes: PMNode[]; targetOffset: number } {
    const targetOffset = parts.slice(0, targetIndex).reduce((sum, node) => sum + node.nodeSize, 0);
    return mergeUntilStable({ nodes: [...parts], index: targetIndex, targetOffset }, 1);
}

function afterListOf(context: ListContext, items: PMNode[]): PMNode | null {
    if (items.length === 0) {
        return null;
    }
    return context.list.type.create(context.list.attrs, items);
}

function listParts(context: ListContext, nodes: PMNode[]): PMNode[] {
    const { children, type, attrs } = context.list;
    const before = type.create(attrs, children.slice(0, context.index + 1));
    const after = afterListOf(context, children.slice(context.index + 1));
    const parts = [before, ...nodes];
    if (after) {
        parts.push(after);
    }
    return parts;
}

function insertSplitList(editor: Editor, context: ListContext, fragment: Fragment): void {
    const nodes = [...fragment.content];
    editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta("skipTrailingNode", true);
        const parts = listParts(context, nodes);
        const merged = mergeListParts(parts, nodes.length);
        tr.replaceWith(context.listPos, context.listPos + context.list.nodeSize, Fragment.fromArray(merged.nodes));
        placeCaret(tr, context.listPos + merged.targetOffset, nodes.at(-1)!);
        dispatch?.(tr);
        return true;
    });
    editor.commands.focus();
}

function insertInList(editor: Editor, fragment: Fragment): boolean {
    const context = listContext(editor);
    if (!context) {
        return false;
    }
    const nodes = [...fragment.content];
    const sameItems = sameListItems(nodes, context.list.type.name);
    if (sameItems) {
        insertListItems(editor, context, sameItems);
        return true;
    }
    const wrappedItems = wrappedListItems(editor, nodes);
    if (wrappedItems) {
        insertListItems(editor, context, wrappedItems);
        return true;
    }
    insertSplitList(editor, context, fragment);
    return true;
}

export { insertInList };
