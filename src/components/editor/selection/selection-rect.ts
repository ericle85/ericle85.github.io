import type { Editor } from "@tiptap/core";
import { combineDisposers, createOverlay, listen, listenCapture, removeElements, type Disposer } from "../../../lib/dom";
import { insertParagraphAtEnd } from "../../../lib/editor";
import { createDragGhost, liftGhost } from "../drag-handle/drag-ghost";
import { topLevelBlocks } from "../drag-handle/drag-handle-drop";
import { createDragScroll } from "../drag-handle/drag-scroll";
import {
    blockElements,
    clearCaret,
    clearDragging,
    clearSelection,
    dragIndices,
    markSelected,
    selectedIndices,
} from "./block-selection";
import { hidePointer } from "./block-selection-plugin";
import {
    beginDragIfNeeded,
    dragBox,
    finishBlockDrag,
    highlight,
    intersecting,
    selectionDrop,
    showIndicator,
    swallowClick,
    type DragState,
    type RectContext,
    type SelectionRectControls,
} from "./selection-rect-block-drag";
import { createSelectionInput } from "./selection-input";

function onMouseMove(context: RectContext, event: MouseEvent): void {
    const { state } = context;
    if (!state.dragging) {
        return;
    }
    const distance = Math.abs(event.clientX - state.startX) + Math.abs(event.clientY - state.startY);
    if (!beginDragIfNeeded(context, distance)) {
        return;
    }
    event.preventDefault();
    globalThis.getSelection()?.removeAllRanges();
    if (state.blockDrag) {
        state.blockDrag.move(event);
        const elements = topLevelBlocks(context.editor).map(({ el }) => el);
        showIndicator(context, elements, selectionDrop(context, elements, event));
        return;
    }
    highlight(context.editor, context.rect, dragBox(state.startX, state.startY, event));
}

function endRectDrag(context: RectContext): void {
    context.scroll.stop();
    document.removeEventListener("mousemove", context.onMove);
    document.removeEventListener("mouseup", context.onUp);
    context.rect.style.display = "none";
    context.indicator.style.display = "none";
    context.state.dragging = false;
    context.state.blockDrag?.ghost.remove();
    context.state.blockDrag = null;
}

function finishRectSelection(context: RectContext, event: MouseEvent): void {
    const { state } = context;
    event.preventDefault();
    if (!context.editor.state.selection.empty) {
        context.editor.commands.setTextSelection(context.editor.state.selection.from);
    }
    document.addEventListener("click", swallowClick, { capture: true, once: true });
    const indices = intersecting(context.editor, dragBox(state.startX, state.startY, event));
    if (indices.length === 0) {
        return;
    }
    markSelected(context.editor, indices);
}

function finishClickWithoutMove(context: RectContext, event: MouseEvent): void {
    const { state } = context;
    if (!state.blockDrag) {
        return;
    }
    if (state.fromHandle) {
        clearCaret(context.editor);
        hidePointer(context.editor);
        markSelected(context.editor, state.blockDrag.indices);
        return;
    }
    context.input.clickBlock(event, state.blockDrag.row);
}

function onMouseUp(context: RectContext, event: MouseEvent): void {
    const { state } = context;
    if (!state.dragging) {
        return;
    }
    const { blockDrag, belowLast } = state;
    if (!state.moved && !blockDrag) {
        clearSelection(context.editor);
    }
    if (!state.moved) {
        finishClickWithoutMove(context, event);
    }
    if (state.moved && blockDrag) {
        event.preventDefault();
        finishBlockDrag(context, blockDrag, event);
    }
    endRectDrag(context);
    if (!state.moved && belowLast) {
        insertParagraphAtEnd(context.editor);
    }
    if (!state.moved || blockDrag) {
        return;
    }
    finishRectSelection(context, event);
}

function startDragState(context: RectContext, event: MouseEvent, blockDrag: DragState["blockDrag"]): void {
    const { state } = context;
    Object.assign(state, {
        startX: event.clientX,
        startY: event.clientY,
        dragging: true,
        moved: false,
        belowLast: false,
        fromHandle: Boolean((event.target as HTMLElement | null)?.closest(".drag-handle")),
        blockDrag,
    });
    state.before = selectedIndices(context.editor);
    document.addEventListener("mousemove", context.onMove);
    document.addEventListener("mouseup", context.onUp);
}

function grabbedBlocks(editor: Editor, block: HTMLElement): { indices: number[]; row: number } | null {
    const elements = blockElements(editor);
    const row = elements.indexOf(block);
    const indices = dragIndices(editor, row);
    if (indices.length === 0) {
        return null;
    }
    return { indices, row };
}

function grabSelected(context: RectContext, event: MouseEvent, block: HTMLElement): boolean {
    const selection = grabbedBlocks(context.editor, block);
    if (event.button !== 0 || context.state.dragging || selection === null) {
        return false;
    }
    const elements = blockElements(context.editor);
    const [first, ...rest] = selection.indices.map((index) => elements[index]!);
    if (!first) {
        return false;
    }
    event.preventDefault();
    event.stopPropagation();
    const ghost = createDragGhost();
    startDragState(context, event, {
        ghost,
        indices: selection.indices,
        row: selection.row,
        doc: context.editor.state.doc,
        move: liftGhost(ghost, [first, ...rest], event),
    });
    return true;
}

function onBlockDragDown(context: RectContext, event: MouseEvent): void {
    document.removeEventListener("click", swallowClick);
    if (context.input.mouseDown(event)) {
        event.preventDefault();
        event.stopPropagation();
        document.addEventListener("click", swallowClick, { capture: true, once: true });
        return;
    }
    const target = event.target as HTMLElement | null;
    const block = target?.closest<HTMLElement>(".selected-block");
    if (block && !target?.closest(".slash-menu")) {
        const listItem = target?.closest<HTMLElement>("li");
        grabSelected(context, event, listItem ?? block);
    }
}

function startEmptyDrag(context: RectContext, event: MouseEvent): void {
    const root = context.editor.view.dom;
    const last = root.lastElementChild;
    const belowContent = last !== null && event.clientY > last.getBoundingClientRect().bottom;
    const target = event.target as HTMLElement | null;
    if (belowContent) {
        event.preventDefault();
        clearSelection(context.editor);
        root.blur();
        globalThis.getSelection()?.removeAllRanges();
        startDragState(context, event, null);
        context.state.belowLast = true;
        return;
    }
    if (target && target !== root && root.contains(target)) {
        clearSelection(context.editor);
        return;
    }
    if (target !== root) {
        root.blur();
        globalThis.getSelection()?.removeAllRanges();
    }
    startDragState(context, event, null);
}

function onMouseDown(context: RectContext, event: MouseEvent): void {
    if (event.button !== 0 || context.state.dragging) {
        return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest(".drag-handle, .slash-menu")) {
        return;
    }
    startEmptyDrag(context, event);
}

function onSelectionKey(context: RectContext, event: KeyboardEvent): void {
    if (event.key === "Escape" && context.state.dragging) {
        endRectDrag(context);
        clearDragging(context.editor);
        markSelected(context.editor, context.state.before);
    } else if (!context.input.keyDown(event)) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
}

function createDragState(): DragState {
    return {
        startX: 0,
        startY: 0,
        dragging: false,
        moved: false,
        belowLast: false,
        fromHandle: false,
        blockDrag: null,
        before: [],
    };
}

function handleMove(context: RectContext, event: MouseEvent): void {
    onMouseMove(context, event);
    if (context.state.blockDrag && context.state.moved) {
        context.scroll.update(event);
    }
}

function createContext(editor: Editor, rect: HTMLElement, indicator: HTMLElement): RectContext {
    const state = createDragState();
    const context: RectContext = {
        editor,
        rect,
        indicator,
        scroll: createDragScroll((event) => handleMove(context, event)),
        input: createSelectionInput(editor),
        state,
        onMove: (event) => handleMove(context, event as MouseEvent),
        onUp: (event) => onMouseUp(context, event as MouseEvent),
        onDown: (event) => onMouseDown(context, event as MouseEvent),
        onBlockDrag: (event) => onBlockDragDown(context, event as MouseEvent),
        onKey: (event) => onSelectionKey(context, event as KeyboardEvent),
    };
    return context;
}

function stopDragTracking(context: RectContext, stopListeners: Disposer): void {
    endRectDrag(context);
    document.removeEventListener("click", swallowClick);
    stopListeners();
    removeElements(context.rect, context.indicator)();
    if (context.editor.isDestroyed) {
        return;
    }
    clearDragging(context.editor);
    clearSelection(context.editor);
}

function registerDragListeners(context: RectContext): Disposer {
    return combineDisposers(
        listenCapture<MouseEvent>(document, "mousedown", context.onBlockDrag),
        listen<MouseEvent>(document, "mousedown", context.onDown),
        listenCapture<KeyboardEvent>(document, "keydown", context.onKey),
    );
}

function registerSelectionRect(editor: Editor): SelectionRectControls {
    const rect = createOverlay("selection-rect");
    const indicator = createOverlay("drop-indicator");
    const context = createContext(editor, rect, indicator);
    const stopListeners = registerDragListeners(context);
    return {
        stop: () => stopDragTracking(context, stopListeners),
        grabSelected: (event, block) => grabSelected(context, event, block),
    };
}

export { registerSelectionRect };
