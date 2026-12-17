import type { Editor } from "@tiptap/core";
import { blockEls, markSelected, type SelectionDrop } from "./block-selection";
import { ownRowRect } from "./selection-rows";

interface DragBox {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

function dragBox(startX: number, startY: number, event: MouseEvent): DragBox {
    return { x0: startX, y0: startY, x1: event.clientX, y1: event.clientY };
}

function boxIntersects(r: DOMRect, box: DragBox): boolean {
    const left = Math.min(box.x0, box.x1);
    const right = Math.max(box.x0, box.x1);
    const top = Math.min(box.y0, box.y1);
    const bottom = Math.max(box.y0, box.y1);
    return r.right > left && r.left < right && r.bottom > top && r.top < bottom;
}

function intersecting(editor: Editor, box: DragBox): number[] {
    return blockEls(editor)
        .map((el, i) => ({ el, i }))
        .filter(({ el }) => boxIntersects(ownRowRect(el), box))
        .map(({ i }) => i);
}

function highlight(editor: Editor, rect: HTMLElement, box: DragBox): void {
    const left = Math.min(box.x0, box.x1);
    const top = Math.min(box.y0, box.y1);
    rect.style.left = `${left}px`;
    rect.style.top = `${top}px`;
    rect.style.width = `${Math.abs(box.x1 - box.x0)}px`;
    rect.style.height = `${Math.abs(box.y1 - box.y0)}px`;
    rect.style.display = "block";
    markSelected(editor, intersecting(editor, box));
}

function boundaries(els: HTMLElement[]): number[] {
    return els.slice(1).map((el, i) => (els[i]!.getBoundingClientRect().bottom + el.getBoundingClientRect().top) / 2);
}

function slotForY(els: HTMLElement[], y: number): number {
    const idx = els.findIndex((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return y <= (top + bottom) / 2;
    });
    if (idx === -1) {
        return els.length;
    }
    return idx;
}

function showDropLine(indicator: HTMLElement, els: HTMLElement[], drop: Pick<SelectionDrop, "slot" | "nested">): void {
    const { slot, nested } = drop;
    const unit = els[Math.min(slot, els.length - 1)];
    if (!unit) {
        return;
    }
    const rect = unit.getBoundingClientRect();
    const mids = boundaries(els);
    let { top } = rect;
    if (slot >= els.length) {
        top = rect.bottom;
    } else if (slot > 0) {
        top = mids[slot - 1] ?? rect.top;
    }
    indicator.style.left = `${nested?.left ?? rect.left}px`;
    indicator.style.width = `${nested?.width ?? rect.width}px`;
    indicator.style.top = `${nested?.y ?? top}px`;
    indicator.style.display = "block";
}

export { boundaries, dragBox, highlight, intersecting, showDropLine, slotForY };
