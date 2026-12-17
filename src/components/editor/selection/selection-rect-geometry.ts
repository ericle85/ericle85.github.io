import type { SelectionDrop } from "./block-selection";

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

export { boundaries, showDropLine, slotForY };
