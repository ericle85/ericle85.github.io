import type { Editor } from "@tiptap/core";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { isListType } from "../blocks/list";
import { type UnitDescriptor, unitDescriptors } from "../drag-handle/drag-handle-drop";

interface SelectionRow {
    pos: number;
    node: PMNode;
    list: PMNode | null;
    listPos: number;
    depth: number;
}

interface NestedDrop {
    row: SelectionRow;
    side: "before" | "after" | "inside";
    left: number;
    width: number;
    y: number;
}

function selectionRows(doc: PMNode): SelectionRow[] {
    const rows: SelectionRow[] = [];
    doc.descendants((node, pos, parent) => {
        if (isListType(node.type.name)) {
            return true;
        }
        if (parent && isListType(parent.type.name)) {
            const $pos = doc.resolve(pos);
            rows.push({ pos, node, list: parent, listPos: $pos.before(), depth: Math.floor($pos.depth / 2) });
            return true;
        }
        if (parent === doc) {
            rows.push({ pos, node, list: null, listPos: -1, depth: 0 });
        }
        return false;
    });
    return rows;
}

function selectedRows(rows: SelectionRow[], indices: number[]): SelectionRow[] {
    const wanted = new Set(indices);
    return rows.reduce<SelectionRow[]>((selected, row, index) => {
        const previous = selected.at(-1);
        if (wanted.has(index) && (!previous || row.pos >= previous.pos + previous.node.nodeSize)) {
            selected.push(row);
        }
        return selected;
    }, []);
}

function dragRowIndices(rows: SelectionRow[], selected: SelectionRow[], index: number): number[] {
    const grabbed = rows[index];
    if (!grabbed) {
        return [];
    }
    const inSelection = (row: SelectionRow): boolean =>
        selected.some(({ pos, node }) => row.pos >= pos && row.pos < pos + node.nodeSize);
    if (!inSelection(grabbed) && grabbed.depth > 0) {
        return [index];
    }
    if (!inSelection(grabbed)) {
        return [];
    }
    const candidates = rows
        .map((row, i) => ({ row, i }))
        .filter(({ row }) => row.depth >= grabbed.depth && inSelection(row))
        .map(({ i }) => i);
    const roots = new Set(selectedRows(rows, candidates));
    return candidates.filter((i) => roots.has(rows[i]!));
}

function ownRowRect(el: HTMLElement): DOMRect {
    const rect = el.getBoundingClientRect();
    if (el.matches(".ProseMirror > a[data-subpage]")) {
        const row = el.parentElement!.getBoundingClientRect();
        return new DOMRect(row.left, rect.top, row.right - row.left, rect.height);
    }
    const list = el.matches("li") && el.querySelector(":scope > :is(ul, ol)");
    if (!list) {
        return rect;
    }
    return new DOMRect(rect.left, rect.top, rect.width, list.getBoundingClientRect().top - rect.top);
}

function dropAtRow(row: SelectionRow, el: HTMLElement, event: MouseEvent): NestedDrop | null {
    const rect = ownRowRect(el);
    const { clientX, clientY } = event;
    if (!row.list || rect.height <= 0 || clientY < rect.top || clientY > rect.bottom + 4) {
        return null;
    }
    if (clientY >= rect.top + rect.height * 0.75 && clientX >= rect.left && clientX < rect.left + 24) {
        return { row, side: "inside", left: rect.left + 22, width: rect.width - 22, y: rect.bottom };
    }
    const gutter = (el.parentElement?.getBoundingClientRect().left ?? rect.left) - 26;
    if (row.depth === 0 || clientX < gutter) {
        return null;
    }
    if (clientY <= rect.top + rect.height / 2) {
        return { row, side: "before", left: rect.left, width: rect.width, y: rect.top };
    }
    return { row, side: "after", left: rect.left, width: rect.width, y: el.getBoundingClientRect().bottom };
}

function nestedDropAt(editor: Editor, event: MouseEvent): NestedDrop | null {
    return selectionRows(editor.state.doc).reduce<NestedDrop | null>((found, row) => {
        const el = editor.view.nodeDOM(row.pos);
        if (found || !(el instanceof HTMLElement)) {
            return found;
        }
        return dropAtRow(row, el, event);
    }, null);
}

function canDropNested(rows: SelectionRow[], drop: NestedDrop, copy: boolean): boolean {
    if (rows.length === 0 || rows.some((row) => !row.list)) {
        return false;
    }
    if (copy) {
        return true;
    }
    return !rows.some(({ pos, node }) => drop.row.pos >= pos && drop.row.pos < pos + node.nodeSize);
}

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

function wrapRows(rows: SelectionRow[]): Fragment {
    const groups = rows.reduce<SelectionRow[][]>((result, row) => {
        const previous = result.at(-1);
        if (row.list && previous?.[0]?.listPos === row.listPos) {
            previous.push(row);
        } else {
            result.push([row]);
        }
        return result;
    }, []);
    return Fragment.fromArray(
        groups.map(([row, ...rest]) => {
            const first = row!;
            return first.list?.copy(Fragment.fromArray([first.node, ...rest.map((item) => item.node)])) ?? first.node;
        }),
    );
}

function insertUnderRow(tr: Transaction, rows: SelectionRow[], drop: NestedDrop): number {
    const { pos } = tr.mapping.mapResult(drop.row.pos + drop.row.node.nodeSize - 1, -1);
    const list = tr.doc.nodeAt(tr.mapping.map(drop.row.pos))?.lastChild;
    if (list && rows.every((row) => row.list?.type === list.type)) {
        tr.insert(
            pos - 1,
            rows.map((row) => row.node),
        );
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
    const units = unitDescriptors(tr.doc);
    const next = units[slot];
    const prev = units[slot - 1];
    const sameListType = (unit: UnitDescriptor | undefined): boolean =>
        Boolean(unit?.listType && rows.every((row) => row.list?.type.name === unit.listType));
    if (next && sameListType(next)) {
        tr.insert(
            next.pos,
            rows.map((row) => row.node),
        );
        return next.pos;
    }
    if (prev && sameListType(prev) && prev.docIndex !== next?.docIndex) {
        const pos = prev.pos + prev.size;
        tr.insert(
            pos,
            rows.map((row) => row.node),
        );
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

export {
    canDropNested,
    dragRowIndices,
    insertNested,
    insertRows,
    nestedDropAt,
    moveRows,
    type NestedDrop,
    ownRowRect,
    removeRows,
    selectedRows,
    selectionRows,
    wrapRows,
};
