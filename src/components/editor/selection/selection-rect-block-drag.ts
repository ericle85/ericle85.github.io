import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { DragScroll } from "../drag-handle/drag-scroll";
import type { SelectionInput } from "./selection-input";
import { topLevelBlocks } from "../drag-handle/drag-handle-drop";
import { ownRowRect } from "./selection-rows";
import {
    blockElements,
    clearDragging,
    markDragging,
    markSelected,
    moveSelected,
    nestedDropFor,
    selectedDropIndex,
    type SelectionDrop,
} from "./block-selection";
import { showDropLine, slotForY } from "./selection-rect-geometry";

interface DragBox {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

function dragBox(startX: number, startY: number, event: MouseEvent): DragBox {
    return { x0: startX, y0: startY, x1: event.clientX, y1: event.clientY };
}

function boxIntersects(rect: DOMRect, box: DragBox): boolean {
    const left = Math.min(box.x0, box.x1);
    const right = Math.max(box.x0, box.x1);
    const top = Math.min(box.y0, box.y1);
    const bottom = Math.max(box.y0, box.y1);
    return rect.right > left && rect.left < right && rect.bottom > top && rect.top < bottom;
}

function intersecting(editor: Editor, box: DragBox): number[] {
    const blocks = blockElements(editor).map((el, index) => ({ el, index }));
    return blocks.filter(({ el }) => boxIntersects(ownRowRect(el), box)).map(({ index }) => index);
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

function swallowClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
}

interface BlockDrag {
    ghost: HTMLElement;
    move: (event: MouseEvent) => void;
    indices: number[];
    row: number;
    doc: PMNode;
}

interface DragState {
    startX: number;
    startY: number;
    dragging: boolean;
    moved: boolean;
    belowLast: boolean;
    fromHandle: boolean;
    before: number[];
    blockDrag: BlockDrag | null;
}

interface RectContext {
    editor: Editor;
    rect: HTMLElement;
    indicator: HTMLElement;
    scroll: DragScroll;
    input: SelectionInput;
    state: DragState;
    onMove: (event: Event) => void;
    onUp: (event: Event) => void;
    onDown: (event: Event) => void;
    onBlockDrag: (event: Event) => void;
    onKey: (event: Event) => void;
}

interface SelectionRectControls {
    stop: () => void;
    grabSelected: (event: MouseEvent, block: HTMLElement) => boolean;
}

function selectionDrop(context: RectContext, elements: HTMLElement[], event: MouseEvent): SelectionDrop {
    const drag = context.state.blockDrag;
    const drop: SelectionDrop = { slot: slotForY(elements, event.clientY), nested: null, copy: event.altKey };
    if (drag?.doc === context.editor.state.doc) {
        drop.nested = nestedDropFor(context.editor, drag.indices, event);
    }
    return drop;
}

function showIndicator(context: RectContext, elements: HTMLElement[], drop: SelectionDrop): void {
    const drag = context.state.blockDrag;
    if (drag?.doc !== context.editor.state.doc || selectedDropIndex(context.editor, drag.indices, drop) === null) {
        context.indicator.style.display = "none";
        return;
    }
    showDropLine(context.indicator, elements, drop);
}

function finishBlockDrag(context: RectContext, drag: BlockDrag, event: MouseEvent): void {
    const elements = topLevelBlocks(context.editor).map(({ el }) => el);
    clearDragging(context.editor);
    context.indicator.style.display = "none";
    const moved =
        drag.doc === context.editor.state.doc &&
        moveSelected(context.editor, drag.indices, selectionDrop(context, elements, event));
    if (moved) {
        markSelected(context.editor, moved);
    }
    document.addEventListener("click", swallowClick, { capture: true, once: true });
}

function beginDragIfNeeded(context: RectContext, distance: number): boolean {
    const { state } = context;
    if (state.moved) {
        return true;
    }
    if (distance < 1) {
        return false;
    }
    state.moved = true;
    const view = context.editor.view as unknown as { input: { mouseDown?: { done: () => void } } };
    view.input.mouseDown?.done();
    if (state.blockDrag?.doc === context.editor.state.doc) {
        markDragging(context.editor, state.blockDrag.indices);
    }
    return true;
}

export {
    beginDragIfNeeded,
    dragBox,
    finishBlockDrag,
    highlight,
    intersecting,
    selectionDrop,
    showIndicator,
    swallowClick,
};
export type { BlockDrag, DragState, RectContext, SelectionRectControls };
