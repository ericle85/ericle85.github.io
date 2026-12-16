import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { createDragGhost, liftGhost, type MoveGhost } from "../drag-handle/drag-ghost";
import { collectElements } from "../drag-handle/drag-handle-drop";
import { createDragScroll, type DragScroll } from "../drag-handle/drag-scroll";
import {
    blockEls,
    clearDragging,
    clearSelection,
    dragIndices,
    handleBlockSelectionKey,
    markDragging,
    markSelected,
    moveSelected,
    nestedDropFor,
    selectedDropIndex,
    type SelectionDrop,
} from "./block-selection";
import { dragBox, highlight, intersecting } from "./selection-rect-geometry";

interface DragState {
    startX: number;
    startY: number;
    dragging: boolean;
    moved: boolean;
    blockDrag: { ghost: HTMLElement; move: MoveGhost; indices: number[]; doc: PMNode } | null;
}

interface RectContext {
    editor: Editor;
    rect: HTMLElement;
    indicator: HTMLElement;
    scroll: DragScroll;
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

function selectionDrop(ctx: RectContext, els: HTMLElement[], event: MouseEvent): SelectionDrop {
    const drag = ctx.state.blockDrag;
    const drop: SelectionDrop = { slot: slotForY(els, event.clientY), nested: null, copy: event.altKey };
    if (drag?.doc === ctx.editor.state.doc) {
        drop.nested = nestedDropFor(ctx.editor, drag.indices, event);
    }
    return drop;
}

function showIndicator(ctx: RectContext, els: HTMLElement[], drop: SelectionDrop): void {
    const { slot, nested } = drop;
    const unit = els[Math.min(slot, els.length - 1)] ?? null;
    const drag = ctx.state.blockDrag;
    if (!unit || drag?.doc !== ctx.editor.state.doc || selectedDropIndex(ctx.editor, drag.indices, drop) === null) {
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
    ctx.indicator.style.left = `${nested?.left ?? rect.left}px`;
    ctx.indicator.style.width = `${nested?.width ?? rect.width}px`;
    ctx.indicator.style.top = `${nested?.y ?? top}px`;
    ctx.indicator.style.display = "block";
}

function finishBlockDrag(ctx: RectContext, drag: NonNullable<DragState["blockDrag"]>, event: MouseEvent): void {
    const els = collectElements(ctx.editor.view.dom);
    clearDragging(ctx.editor);
    ctx.indicator.style.display = "none";
    const moved =
        drag.doc === ctx.editor.state.doc && moveSelected(ctx.editor, drag.indices, selectionDrop(ctx, els, event));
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
        showIndicator(ctx, els, selectionDrop(ctx, els, event));
        return;
    }
    highlight(ctx.editor, ctx.rect, dragBox(state.startX, state.startY, event));
}

function onMouseUp(ctx: RectContext, event: MouseEvent): void {
    ctx.scroll.stop();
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
    if (!state.moved && !blockDrag) {
        clearSelection(ctx.editor);
        return;
    }
    if (!state.moved) {
        state.blockDrag = null;
        return;
    }
    event.preventDefault();
    if (blockDrag) {
        finishBlockDrag(ctx, blockDrag, event);
        state.blockDrag = null;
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
    document.removeEventListener("click", swallowClick, true);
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
    const root = ctx.editor.view.dom;
    if (target && target !== root && root.contains(target)) {
        clearSelection(ctx.editor);
        return;
    }
    if (target !== root) {
        root.blur();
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
        scroll: createDragScroll((event) => onMouseMove(ctx, event)),
        state,
        onMove: (event) => {
            onMouseMove(ctx, event as MouseEvent);
            if (state.blockDrag && state.moved) {
                ctx.scroll.update(event as MouseEvent);
            }
        },
        onUp: (event) => onMouseUp(ctx, event as MouseEvent),
        onDown: (event) => onMouseDown(ctx, event as MouseEvent),
        onBlockDrag: (event) => onBlockDragDown(ctx, event as MouseEvent),
        onKey: (event) => handleBlockSelectionKey(editor, event as KeyboardEvent),
    };
    document.addEventListener("mousedown", ctx.onBlockDrag, true);
    document.addEventListener("mousedown", ctx.onDown);
    document.addEventListener("keydown", ctx.onKey, true);
    const stop = () => {
        ctx.scroll.stop();
        document.removeEventListener("click", swallowClick, true);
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
