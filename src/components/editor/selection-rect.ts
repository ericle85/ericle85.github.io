import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { createDragGhost, liftGhost, type MoveGhost } from "../drag-handle/drag-ghost";
import { collectElements } from "../drag-handle/drag-handle-drop";
import {
    blockEls,
    clearDragging,
    clearSelection,
    dragIndices,
    handleBlockSelectionKey,
    markDragging,
    markSelected,
    moveSelected,
    selectedDropIndex,
} from "./block-selection";
import { ownRowRect } from "./selection-rows";

interface DragState {
    startX: number;
    startY: number;
    dragging: boolean;
    moved: boolean;
    blockDrag: { ghost: HTMLElement; move: MoveGhost; indices: number[]; doc: PMNode } | null;
}

interface DragBox {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

interface RectContext {
    editor: Editor;
    rect: HTMLElement;
    indicator: HTMLElement;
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

function createOverlay(className: string): HTMLElement {
    const el = document.createElement("div");
    el.className = className;
    el.style.display = "none";
    document.body.append(el);
    return el;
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

function swallowClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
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

function showIndicator(ctx: RectContext, els: HTMLElement[], slot: number): void {
    const unit = els[Math.min(slot, els.length - 1)] ?? null;
    const drag = ctx.state.blockDrag;
    if (!unit || drag?.doc !== ctx.editor.state.doc || selectedDropIndex(ctx.editor, drag.indices, slot) === null) {
        ctx.indicator.style.display = "none";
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
    ctx.indicator.style.left = `${rect.left}px`;
    ctx.indicator.style.width = `${rect.width}px`;
    ctx.indicator.style.top = `${top}px`;
    ctx.indicator.style.display = "block";
}

function finishBlockDrag(ctx: RectContext, drag: NonNullable<DragState["blockDrag"]>, y: number): void {
    const els = collectElements(ctx.editor.view.dom);
    clearDragging(ctx.editor);
    ctx.indicator.style.display = "none";
    const moved = drag.doc === ctx.editor.state.doc && moveSelected(ctx.editor, drag.indices, slotForY(els, y));
    if (moved) {
        markSelected(ctx.editor, moved);
    }
    document.addEventListener("click", swallowClick, { capture: true, once: true });
}

function beginDragIfNeeded(ctx: RectContext, dx: number): boolean {
    const { state } = ctx;
    if (state.moved) {
        return true;
    }
    if (dx < 1) {
        return false;
    }
    state.moved = true;
    const view = ctx.editor.view as unknown as { input: { mouseDown?: { done: () => void } } };
    view.input.mouseDown?.done();
    if (state.blockDrag?.doc === ctx.editor.state.doc) {
        markDragging(ctx.editor, state.blockDrag.indices);
    }
    return true;
}

function onMouseMove(ctx: RectContext, event: MouseEvent): void {
    const { state } = ctx;
    if (!state.dragging) {
        return;
    }
    const dx = Math.abs(event.clientX - state.startX) + Math.abs(event.clientY - state.startY);
    if (!beginDragIfNeeded(ctx, dx)) {
        return;
    }
    event.preventDefault();
    globalThis.getSelection()?.removeAllRanges();
    if (state.blockDrag) {
        state.blockDrag.move(event);
        const els = collectElements(ctx.editor.view.dom);
        showIndicator(ctx, els, slotForY(els, event.clientY));
        return;
    }
    highlight(ctx.editor, ctx.rect, dragBox(state.startX, state.startY, event));
}

function onMouseUp(ctx: RectContext, event: MouseEvent): void {
    document.removeEventListener("mousemove", ctx.onMove);
    document.removeEventListener("mouseup", ctx.onUp);
    ctx.rect.style.display = "none";
    const { state } = ctx;
    if (!state.dragging) {
        return;
    }
    state.dragging = false;
    const { blockDrag } = state;
    blockDrag?.ghost.remove();
    state.blockDrag = null;
    if (!state.moved && !blockDrag) {
        clearSelection(ctx.editor);
        return;
    }
    if (!state.moved) {
        return;
    }
    event.preventDefault();
    if (blockDrag) {
        finishBlockDrag(ctx, blockDrag, event.clientY);
        return;
    }
    if (!ctx.editor.state.selection.empty) {
        ctx.editor.commands.setTextSelection(ctx.editor.state.selection.from);
    }
    document.addEventListener("click", swallowClick, { capture: true, once: true });
    const indices = intersecting(ctx.editor, dragBox(state.startX, state.startY, event));
    if (indices.length === 0) {
        return;
    }
    markSelected(ctx.editor, indices);
}

function beginRectDrag(ctx: RectContext, event: MouseEvent, blockDrag: DragState["blockDrag"]): void {
    const { state } = ctx;
    Object.assign(state, { startX: event.clientX, startY: event.clientY, dragging: true, moved: false, blockDrag });
    document.addEventListener("mousemove", ctx.onMove);
    document.addEventListener("mouseup", ctx.onUp);
}

function grabSelected(ctx: RectContext, event: MouseEvent, block: HTMLElement): boolean {
    const els = blockEls(ctx.editor);
    const indices = dragIndices(ctx.editor, els.indexOf(block));
    const [first, ...rest] = indices.map((selected) => els[selected]!);
    if (event.button !== 0 || ctx.state.dragging || !first) {
        return false;
    }
    event.preventDefault();
    event.stopPropagation();
    const ghost = createDragGhost();
    beginRectDrag(ctx, event, {
        ghost,
        indices,
        doc: ctx.editor.state.doc,
        move: liftGhost(ghost, [first, ...rest], event),
    });
    return true;
}

function onBlockDragDown(ctx: RectContext, event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const block = target?.closest<HTMLElement>(".selected-block");
    if (block && !target?.closest(".slash-menu")) {
        grabSelected(ctx, event, target?.closest<HTMLElement>("li") ?? block);
    }
}

function onMouseDown(ctx: RectContext, event: MouseEvent): void {
    if (event.button !== 0) {
        return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest(".drag-handle, .slash-menu")) {
        return;
    }
    if (ctx.state.dragging) {
        return;
    }
    if (!target?.closest(".ProseMirror > *")) {
        ctx.editor.view.dom.blur();
        globalThis.getSelection()?.removeAllRanges();
    }
    beginRectDrag(ctx, event, null);
}

function registerSelectionRect(editor: Editor): SelectionRectControls {
    const rect = createOverlay("selection-rect");
    const indicator = createOverlay("drop-indicator");
    const state: DragState = { startX: 0, startY: 0, dragging: false, moved: false, blockDrag: null };
    const ctx: RectContext = {
        editor,
        rect,
        indicator,
        state,
        onMove: (event) => onMouseMove(ctx, event as MouseEvent),
        onUp: (event) => onMouseUp(ctx, event as MouseEvent),
        onDown: (event) => onMouseDown(ctx, event as MouseEvent),
        onBlockDrag: (event) => onBlockDragDown(ctx, event as MouseEvent),
        onKey: (event) => handleBlockSelectionKey(editor, event as KeyboardEvent),
    };
    document.addEventListener("mousedown", ctx.onBlockDrag, true);
    document.addEventListener("mousedown", ctx.onDown);
    document.addEventListener("keydown", ctx.onKey, true);
    const stop = () => {
        document.removeEventListener("mousedown", ctx.onBlockDrag, true);
        document.removeEventListener("mousedown", ctx.onDown);
        document.removeEventListener("mousemove", ctx.onMove);
        document.removeEventListener("mouseup", ctx.onUp);
        document.removeEventListener("keydown", ctx.onKey, true);
        rect.remove();
        indicator.remove();
        state.blockDrag?.ghost.remove();
        if (editor.isDestroyed) {
            return;
        }
        clearDragging(editor);
        clearSelection(editor);
    };
    return { stop, grabSelected: (event, block) => grabSelected(ctx, event, block) };
}

export { registerSelectionRect };
