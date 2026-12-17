import type { Editor } from "@tiptap/core";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { isListType } from "../blocks/defined-blocks/list/types";
import { type BlockDescriptor, blockDescriptors } from "../drag-handle/drag-handle-drop";
import type { NestedDrop, SelectionRow } from "./selection-rows";

function removeRow(tr: Transaction, pos: number): void {
    const from = tr.mapping.map(pos);
    const $from = tr.doc.resolve(from);
    if (isListType($from.parent.type.name) && $from.parent.childCount === 1) {
        tr.delete($from.before(), $from.after());
        return;
    }
    tr.delete(from, from + $from.nodeAfter!.nodeSize);
}

function removeRows(tr: Transaction, positions: number[]): void {
    for (let index = positions.length - 1; index >= 0; index -= 1) {
        removeRow(tr, positions[index]!);
    }
}

function moveRows(editor: Editor, positions: number[], insert: (tr: Transaction) => number): boolean {
    return editor.commands.command(({ tr, dispatch }) => {
        tr.setMeta("skipTrailingNode", true);
        removeRows(tr, positions);
        const anchor = insert(tr);
        tr.setSelection(TextSelection.near(tr.doc.resolve(anchor)));
        dispatch?.(tr);
        return true;
    });
}

function appendRowGroup(groups: SelectionRow[][], row: SelectionRow): void {
    const previous = groups.at(-1);
    if (row.list && previous?.[0]?.listPos === row.listPos) {
        previous.push(row);
        return;
    }
    groups.push([row]);
}

function wrapRowGroup(group: SelectionRow[]): PMNode {
    const [first, ...rest] = group;
    const node = first!;
    if (!node.list) {
        return node.node;
    }
    return node.list.copy(Fragment.fromArray([node.node, ...rest.map((item) => item.node)]));
}

function wrapRows(rows: SelectionRow[]): Fragment {
    const groups: SelectionRow[][] = [];
    for (const row of rows) {
        appendRowGroup(groups, row);
    }
    return Fragment.fromArray(groups.map(wrapRowGroup));
}

function insertUnderRow(tr: Transaction, rows: SelectionRow[], drop: NestedDrop): number {
    const { pos } = tr.mapping.mapResult(drop.row.pos + drop.row.node.nodeSize - 1, -1);
    const list = tr.doc.nodeAt(tr.mapping.map(drop.row.pos))?.lastChild;
    if (list && rows.every((row) => row.list?.type === list.type)) {
        const nodes = rows.map((row) => row.node);
        tr.insert(pos - 1, nodes);
        return pos - 1;
    }
    tr.insert(pos, wrapRows(rows));
    return pos;
}

function splitPosition(tr: Transaction, pos: number): number {
    const $pos = tr.doc.resolve(pos);
    if ($pos.parentOffset === 0) {
        return $pos.before();
    }
    if ($pos.parentOffset === $pos.parent.content.size) {
        return $pos.after();
    }
    tr.split(pos);
    return pos + 1;
}

function insertNested(tr: Transaction, rows: SelectionRow[], drop: NestedDrop): number {
    const from = drop.row.pos;
    const end = from + drop.row.node.nodeSize;
    if (drop.side === "inside") {
        return insertUnderRow(tr, rows, drop);
    }
    let pos = tr.mapping.map(from);
    if (drop.side === "after") {
        ({ pos } = tr.mapping.mapResult(end, -1));
    }
    if (rows.some((row) => row.list?.type !== drop.row.list?.type)) {
        const boundary = splitPosition(tr, pos);
        tr.insert(boundary, wrapRows(rows));
        return boundary;
    }
    tr.insert(
        pos,
        rows.map((row) => row.node),
    );
    return pos;
}

function insertRows(tr: Transaction, rows: SelectionRow[], slot: number): number {
    const units = blockDescriptors(tr.doc);
    const next = units[slot];
    const prev = units[slot - 1];
    const sameListType = (unit: BlockDescriptor | undefined): boolean =>
        Boolean(unit?.listType && rows.every((row) => row.list?.type.name === unit.listType));
    const nodes = rows.map((row) => row.node);
    if (next && sameListType(next)) {
        tr.insert(next.pos, nodes);
        return next.pos;
    }
    if (prev && sameListType(prev) && prev.docIndex !== next?.docIndex) {
        const pos = prev.pos + prev.size;
        tr.insert(pos, nodes);
        return pos;
    }
    if (next?.listType && next.docIndex === prev?.docIndex) {
        tr.split(next.pos);
        tr.insert(next.pos + 1, wrapRows(rows));
        return next.pos + 1;
    }
    let pos = next?.pos ?? tr.doc.content.size;
    if (next?.listType) {
        pos = tr.doc.resolve(pos).before();
    }
    tr.insert(pos, wrapRows(rows));
    return pos;
}

export { insertNested, insertRows, moveRows, removeRows, wrapRows };
