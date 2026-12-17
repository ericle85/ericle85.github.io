import { boundaries } from "../selection/selection-rect-geometry";
import { ownRowRect } from "../selection/selection-rows";
import { createDragGhost } from "./drag-ghost";
import { createDragScroll, type DragScroll } from "./drag-scroll";
import type { DraggableBlock } from "./drag-handle-drop";

interface DragHandleElements {
    handle: HTMLButtonElement;
    indicator: HTMLDivElement;
    ghost: HTMLElement;
}

interface HandleDisplay {
    handle: HTMLButtonElement;
    hovered: HTMLElement | null;
}

function createDragHandleElements(): DragHandleElements {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "drag-handle";
    handle.setAttribute("aria-label", "Drag to reorder");
    handle.textContent = "⋮⋮";
    const indicator = document.createElement("div");
    indicator.className = "drop-indicator";
    document.body.append(handle, indicator);
    handle.style.display = "none";
    indicator.style.display = "none";
    return { handle, indicator, ghost: createDragGhost() };
}

function hoverSlot(blocks: DraggableBlock[], y: number): number {
    const index = boundaries(blocks.map(({ el }) => el)).findIndex((mid) => y <= mid);
    if (index === -1) {
        return blocks.length - 1;
    }
    return index;
}

function hideHandle(display: HandleDisplay): void {
    display.handle.style.display = "none";
    display.hovered = null;
}

function handleLineHeight(style: CSSStyleDeclaration): number {
    const lineHeight = Number(style.lineHeight.replace(/px$/u, ""));
    if (lineHeight) {
        return lineHeight;
    }
    return Number(style.fontSize.replace(/px$/u, "")) * 1.2;
}

function showHandle(display: HandleDisplay, block: HTMLElement | undefined): void {
    if (!block) {
        hideHandle(display);
        return;
    }
    const rect = ownRowRect(block);
    const host = block.closest("li")?.parentElement?.getBoundingClientRect();
    display.handle.style.display = "block";
    display.handle.style.left = `${(host ?? rect).left - display.handle.offsetWidth - 15}px`;
    const lineHeight = handleLineHeight(getComputedStyle(block));
    const span = Math.min(lineHeight, rect.height || lineHeight);
    display.handle.style.top = `${rect.top + (span - display.handle.offsetHeight) / 2}px`;
    display.hovered = block;
}

function outsideEditor(rect: DOMRect, event: MouseEvent): boolean {
    return (
        event.clientX < rect.left - 60 ||
        event.clientX > rect.right + 40 ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
    );
}

function createHandleScroll(handler: (event: MouseEvent) => void): DragScroll {
    return createDragScroll(handler);
}

export { createDragHandleElements, createHandleScroll, hideHandle, hoverSlot, outsideEditor, showHandle };
export type { DragHandleElements, HandleDisplay };
