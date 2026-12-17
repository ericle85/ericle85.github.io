import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { isListType } from "../blocks/defined-blocks/list/types";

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

interface RowVisit {
    doc: PMNode;
    rows: SelectionRow[];
    node: PMNode;
    pos: number;
    parent: PMNode | null;
}

function collectRow(visit: RowVisit): boolean {
    const { doc, rows, node, pos, parent } = visit;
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
}

function selectionRows(doc: PMNode): SelectionRow[] {
    const rows: SelectionRow[] = [];
    doc.descendants((node, pos, parent) => collectRow({ doc, rows, node, pos, parent }));
    return rows;
}

interface RowSelection {
    wanted: Set<number>;
    selected: SelectionRow[];
}

function appendSelectedRow(selection: RowSelection, row: SelectionRow, index: number): void {
    const previous = selection.selected.at(-1);
    if (!selection.wanted.has(index)) {
        return;
    }
    if (previous && row.pos < previous.pos + previous.node.nodeSize) {
        return;
    }
    selection.selected.push(row);
}

function selectedRows(rows: SelectionRow[], indices: number[]): SelectionRow[] {
    const selection: RowSelection = { wanted: new Set(indices), selected: [] };
    for (const [index, row] of rows.entries()) {
        appendSelectedRow(selection, row, index);
    }
    return selection.selected;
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

function dropForRow(editor: Editor, row: SelectionRow, event: MouseEvent): NestedDrop | null {
    const el = editor.view.nodeDOM(row.pos);
    if (!(el instanceof HTMLElement)) {
        return null;
    }
    return dropAtRow(row, el, event);
}

function nestedDropAt(editor: Editor, event: MouseEvent): NestedDrop | null {
    const rows = selectionRows(editor.state.doc);
    return rows.reduce<NestedDrop | null>((found, row) => found ?? dropForRow(editor, row, event), null);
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

export { canDropNested, dragRowIndices, nestedDropAt, ownRowRect, selectedRows, selectionRows };
export type { NestedDrop, SelectionRow };
