import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { insertParagraphAtEnd } from "../../lib/editor";
import { createDragGhost, liftGhost, type MoveGhost } from "../drag-handle/drag-ghost";
import { topLevelUnits } from "../drag-handle/drag-handle-drop";
import { createDragScroll, type DragScroll } from "../drag-handle/drag-scroll";
import {
    blockEls,
    clearCaret,
    clearDragging,
    clearSelection,
    dragIndices,
    hidePointer,
    markDragging,
    markSelected,
    moveSelected,
    nestedDropFor,
    selectedDropIndex,
    selectedIndices,
    type SelectionDrop,
} from "./block-selection";
import { dragBox, highlight, intersecting, showDropLine, slotForY } from "./selection-rect-geometry";
import { createSelectionInput, type SelectionInput } from "./selection-input";

interface DragState {
    startX: number;
    startY: number;
    dragging: boolean;
    moved: boolean;
    belowLast: boolean;
    fromHandle: boolean;
    before: number[];
    blockDrag: { ghost: HTMLElement; move: MoveGhost; indices: number[]; row: number; doc: PMNode } | null;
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

function selectionDrop(ctx: RectContext, els: HTMLElement[], event: MouseEvent): SelectionDrop {
    const drag = ctx.state.blockDrag;
    const drop: SelectionDrop = { slot: slotForY(els, event.clientY), nested: null, copy: event.altKey };
    if (drag?.doc === ctx.editor.state.doc) {
        drop.nested = nestedDropFor(ctx.editor, drag.indices, event);
    }
    return drop;
}

function showIndicator(ctx: RectContext, els: HTMLElement[], drop: SelectionDrop): void {
    const drag = ctx.state.blockDrag;
    if (drag?.doc !== ctx.editor.state.doc || selectedDropIndex(ctx.editor, drag.indices, drop) === null) {
        ctx.indicator.style.display = "none";
        return;
    }
    showDropLine(ctx.indicator, els, drop);
}

function finishBlockDrag(ctx: RectContext, drag: NonNullable<DragState["blockDrag"]>, event: MouseEvent): void {
    const els = topLevelUnits(ctx.editor).map(({ el }) => el);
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
        const els = topLevelUnits(ctx.editor).map(({ el }) => el);
        showIndicator(ctx, els, selectionDrop(ctx, els, event));
        return;
    }
    highlight(ctx.editor, ctx.rect, dragBox(state.startX, state.startY, event));
}

function endRectDrag(ctx: RectContext): void {
    ctx.scroll.stop();
    document.removeEventListener("mousemove", ctx.onMove);
    document.removeEventListener("mouseup", ctx.onUp);
    ctx.rect.style.display = "none";
    ctx.indicator.style.display = "none";
    ctx.state.dragging = false;
    ctx.state.blockDrag?.ghost.remove();
    ctx.state.blockDrag = null;
}

function onMouseUp(ctx: RectContext, event: MouseEvent): void {
    const { state } = ctx;
    if (!state.dragging) {
        return;
    }
    const { blockDrag, belowLast } = state;
    if (!state.moved && !blockDrag) {
        clearSelection(ctx.editor);
    }
    if (!state.moved && blockDrag && state.fromHandle) {
        clearCaret(ctx.editor);
        hidePointer(ctx.editor);
        markSelected(ctx.editor, blockDrag.indices);
    }
    if (!state.moved && blockDrag && !state.fromHandle) {
        ctx.input.clickBlock(event, blockDrag.row);
    }
    if (state.moved && blockDrag) {
        event.preventDefault();
        finishBlockDrag(ctx, blockDrag, event);
    }
    endRectDrag(ctx);
    if (!state.moved && belowLast) {
        insertParagraphAtEnd(ctx.editor);
    }
    if (!state.moved || blockDrag) {
        return;
    }
    event.preventDefault();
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
    Object.assign(state, {
        startX: event.clientX,
        startY: event.clientY,
        dragging: true,
        moved: false,
        belowLast: false,
        fromHandle: Boolean((event.target as HTMLElement | null)?.closest(".drag-handle")),
        blockDrag,
    });
    state.before = selectedIndices(ctx.editor);
    document.addEventListener("mousemove", ctx.onMove);
    document.addEventListener("mouseup", ctx.onUp);
}

function grabSelected(ctx: RectContext, event: MouseEvent, block: HTMLElement): boolean {
    const els = blockEls(ctx.editor);
    const row = els.indexOf(block);
    const indices = dragIndices(ctx.editor, row);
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
        row,
        doc: ctx.editor.state.doc,
        move: liftGhost(ghost, [first, ...rest], event),
    });
    return true;
}

function onBlockDragDown(ctx: RectContext, event: MouseEvent): void {
    document.removeEventListener("click", swallowClick, true);
    if (ctx.input.mouseDown(event)) {
        event.preventDefault();
        event.stopPropagation();
        document.addEventListener("click", swallowClick, { capture: true, once: true });
        return;
    }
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
    const last = root.lastElementChild;
    if (last !== null && event.clientY > last.getBoundingClientRect().bottom) {
        event.preventDefault();
        clearSelection(ctx.editor);
        root.blur();
        globalThis.getSelection()?.removeAllRanges();
        beginRectDrag(ctx, event, null);
        ctx.state.belowLast = true;
        return;
    }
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

function onSelectionKey(ctx: RectContext, event: KeyboardEvent): void {
    if (event.key === "Escape" && ctx.state.dragging) {
        endRectDrag(ctx);
        clearDragging(ctx.editor);
        markSelected(ctx.editor, ctx.state.before);
    } else if (!ctx.input.keyDown(event)) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
}

function registerSelectionRect(editor: Editor): SelectionRectControls {
    const rect = createOverlay("selection-rect");
    const indicator = createOverlay("drop-indicator");
    const state: DragState = {
        startX: 0,
        startY: 0,
        dragging: false,
        moved: false,
        belowLast: false,
        fromHandle: false,
        blockDrag: null,
        before: [],
    };
    const ctx: RectContext = {
        editor,
        rect,
        indicator,
        scroll: createDragScroll((event) => onMouseMove(ctx, event)),
        input: createSelectionInput(editor),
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
        onKey: (event) => onSelectionKey(ctx, event as KeyboardEvent),
    };
    document.addEventListener("mousedown", ctx.onBlockDrag, true);
    document.addEventListener("mousedown", ctx.onDown);
    document.addEventListener("keydown", ctx.onKey, true);
    const stop = () => {
        endRectDrag(ctx);
        document.removeEventListener("click", swallowClick, true);
        document.removeEventListener("mousedown", ctx.onBlockDrag, true);
        document.removeEventListener("mousedown", ctx.onDown);
        document.removeEventListener("keydown", ctx.onKey, true);
        rect.remove();
        indicator.remove();
        if (editor.isDestroyed) {
            return;
        }
        clearDragging(editor);
        clearSelection(editor);
    };
    return { stop, grabSelected: (event, block) => grabSelected(ctx, event, block) };
}

export { registerSelectionRect };
