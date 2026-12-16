import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { isListType, posOfIndex } from "../drag-handle/drag-handle-moves";
import { type UnitDescriptor, unitDescriptors } from "../drag-handle/drag-handle-drop";

interface SelectionRow {
    pos: number;
    node: PMNode;
    list: PMNode | null;
    listPos: number;
    depth: number;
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
    const list = el.matches("li") && el.querySelector(":scope > :is(ul, ol)");
    if (!list) {
        return rect;
    }
    return new DOMRect(rect.left, rect.top, rect.width, list.getBoundingClientRect().top - rect.top);
}

function removeRow(tr: Transaction, row: SelectionRow): void {
    const from = tr.mapping.map(row.pos);
    const $from = tr.doc.resolve(from);
    if (row.list && $from.parent.childCount === 1) {
        tr.delete($from.before(), $from.after());
        return;
    }
    tr.delete(from, from + row.node.nodeSize);
}

function removeRows(tr: Transaction, rows: SelectionRow[]): void {
    for (let index = rows.length - 1; index >= 0; index -= 1) {
        removeRow(tr, rows[index]!);
    }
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
    const pos = posOfIndex(tr.doc, next?.docIndex ?? tr.doc.childCount);
    tr.insert(pos, wrapRows(rows));
    return pos;
}

export { dragRowIndices, insertRows, ownRowRect, removeRows, selectedRows, selectionRows };
