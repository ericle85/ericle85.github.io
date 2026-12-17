import type { Editor } from "@tiptap/core";
import { combineDisposers, listen, listenCapture, removeElements, type Disposer } from "../../../lib/dom";
import {
    clearCaret,
    markSelected,
    moveSelected,
    nestedDropFor,
    selectedDropIndex,
    type SelectionDrop,
} from "../selection/block-selection";
import { hidePointer } from "../selection/block-selection-plugin";
import { showDropLine, slotForY as dropSlotAtY } from "../selection/selection-rect-geometry";
import { ownRowRect, selectionRows } from "../selection/selection-rows";
import { liftGhost, type MoveGhost } from "./drag-ghost";
import { resolveDrop, topLevelBlocks, type Drop, type DraggableBlock } from "./drag-handle-drop";
import { moveBlockMergingLists, moveListItem, moveListItemToNewList, splitListAt } from "./drag-handle-moves";
import {
    createDragHandleElements,
    createHandleScroll,
    hideHandle,
    hoverSlot,
    outsideEditor,
    showHandle,
    type HandleDisplay,
} from "./drag-handle-view";

type HandleScroll = ReturnType<typeof createHandleScroll>;

interface DragHandleState extends HandleDisplay {
    editor: Editor;
    indicator: HTMLDivElement;
    ghost: HTMLElement;
    draggedIndex: number;
    dragMoved: boolean;
    groupDragging: boolean;
    dropSlot: number;
    moveGhost: MoveGhost | null;
}

type GrabSelected = (event: MouseEvent, block: HTMLElement) => boolean;

function draggedRowIndex(state: DragHandleState): number {
    const pos = topLevelBlocks(state.editor)[state.draggedIndex]?.pos;
    return selectionRows(state.editor.state.doc).findIndex((row) => row.pos === pos);
}

function selectionDropForDrag(state: DragHandleState, event: MouseEvent): SelectionDrop {
    return {
        slot: state.dropSlot,
        nested: nestedDropFor(state.editor, [draggedRowIndex(state)], event),
        copy: event.altKey,
    };
}

function updateIndicator(state: DragHandleState, slot: number, event: MouseEvent): void {
    const drop = selectionDropForDrag(state, event);
    if (drop.nested && selectedDropIndex(state.editor, [draggedRowIndex(state)], drop) === null) {
        state.indicator.style.display = "none";
        return;
    }
    const blocks = topLevelBlocks(state.editor);
    if (drop.nested || drop.copy || resolveDrop(blocks, state.draggedIndex, slot)) {
        const elements = blocks.map((block) => block.el);
        showDropLine(state.indicator, elements, drop);
        return;
    }
    state.indicator.style.display = "none";
}

function nestedBlockUnderPointer(editor: Editor, clientY: number): HTMLElement | undefined {
    const children = editor.view.dom.querySelectorAll<HTMLElement>(":scope > :is(ul, ol) li li");
    return [...children].find((el) => {
        const { top, bottom } = ownRowRect(el);
        return clientY >= top && clientY < bottom;
    });
}

function handleMouseMove(state: DragHandleState, event: MouseEvent): void {
    if (state.draggedIndex >= 0 || state.groupDragging) {
        return;
    }
    const rect = state.editor.view.dom.getBoundingClientRect();
    if (outsideEditor(rect, event)) {
        hideHandle(state);
        return;
    }
    const blocks = topLevelBlocks(state.editor);
    const nested = nestedBlockUnderPointer(state.editor, event.clientY);
    showHandle(state, nested ?? blocks[hoverSlot(blocks, event.clientY)]?.el);
}

function handlerMouseDown(state: DragHandleState, event: MouseEvent, grabSelected?: GrabSelected): void {
    const block = state.hovered;
    if (event.button !== 0 || !block) {
        return;
    }
    if (grabSelected?.(event, block)) {
        state.groupDragging = true;
        hideHandle(state);
        return;
    }
    const index = topLevelBlocks(state.editor).findIndex((blockElement) => blockElement.el === block);
    if (index === -1) {
        return;
    }
    event.preventDefault();
    state.draggedIndex = index;
    state.dropSlot = index;
    state.moveGhost = liftGhost(state.ghost, [block], event);
    block.classList.add("dragging");
    hideHandle(state);
    updateIndicator(state, state.dropSlot, event);
    state.moveGhost(event);
}

function handleDocMouseMove(state: DragHandleState, event: MouseEvent): void {
    if (state.draggedIndex < 0) {
        return;
    }
    state.dragMoved = true;
    state.dropSlot = dropSlotAtY(
        topLevelBlocks(state.editor).map((block) => block.el),
        event.clientY,
    );
    updateIndicator(state, state.dropSlot, event);
    state.moveGhost?.(event);
}

function applyDrop(editor: Editor, block: DraggableBlock, drop: Drop): void {
    if (drop === null) {
        return;
    }
    if (drop.type === "item") {
        moveListItem({ editor, fromPos: block.pos, targetPos: drop.targetPos, after: drop.after });
        return;
    }
    if (drop.type === "newList") {
        moveListItemToNewList(editor, block.pos, drop.targetIndex);
        return;
    }
    if (drop.type === "splitList") {
        splitListAt({ editor, listDocIndex: drop.listDocIndex, splitPos: drop.splitPos, blockFrom: block.docIndex });
        return;
    }
    moveBlockMergingLists(editor, block.docIndex, drop.to);
}

function resetDrag(state: DragHandleState, block: DraggableBlock | undefined): void {
    state.groupDragging = false;
    block?.el.classList.remove("dragging");
    state.indicator.style.display = "none";
    state.ghost.style.display = "none";
    state.moveGhost = null;
    state.draggedIndex = -1;
    state.dropSlot = -1;
    state.dragMoved = false;
}

function finishDragWithoutMove(state: DragHandleState, index: number): void {
    if (index < 0) {
        return;
    }
    clearCaret(state.editor);
    hidePointer(state.editor);
    markSelected(state.editor, [index]);
}

function handleDocMouseUp(state: DragHandleState, event: MouseEvent): void {
    state.groupDragging = false;
    if (state.draggedIndex < 0) {
        return;
    }
    const blocks = topLevelBlocks(state.editor);
    const { draggedIndex, dropSlot, dragMoved } = state;
    const drop = selectionDropForDrag(state, event);
    const rowIndex = draggedRowIndex(state);
    resetDrag(state, blocks[draggedIndex]);
    if (!dragMoved) {
        finishDragWithoutMove(state, rowIndex);
        return;
    }
    if (rowIndex >= 0 && (drop.copy || drop.nested)) {
        moveSelected(state.editor, [rowIndex], drop);
        return;
    }
    const block = blocks[draggedIndex] ?? null;
    const resolvedDrop = resolveDrop(blocks, draggedIndex, dropSlot);
    if (!block || !resolvedDrop) {
        return;
    }
    applyDrop(state.editor, block, resolvedDrop);
}

function escapeKey(state: DragHandleState, scroll: HandleScroll, event: KeyboardEvent): boolean {
    if (event.key !== "Escape") {
        return false;
    }
    if (state.groupDragging) {
        state.groupDragging = false;
        return true;
    }
    if (state.draggedIndex < 0) {
        return false;
    }
    scroll.stop();
    resetDrag(state, topLevelBlocks(state.editor)[state.draggedIndex]);
    event.preventDefault();
    event.stopPropagation();
    return true;
}

function createState(editor: Editor): DragHandleState {
    const elements = createDragHandleElements();
    return {
        editor,
        ...elements,
        draggedIndex: -1,
        dragMoved: false,
        groupDragging: false,
        dropSlot: -1,
        hovered: null,
        moveGhost: null,
    };
}

function handleDocMouseMoveWithScroll(state: DragHandleState, scroll: HandleScroll, event: MouseEvent): void {
    handleDocMouseMove(state, event);
    if (state.draggedIndex >= 0) {
        scroll.update(event);
    }
}

function handleEditorUpdate(state: DragHandleState): void {
    if (state.draggedIndex < 0) {
        hideHandle(state);
    }
}

function handleGlobalKeyDown(state: DragHandleState, scroll: HandleScroll, event: KeyboardEvent): void {
    if (escapeKey(state, scroll, event)) {
        return;
    }
    if (state.draggedIndex < 0 && event.key.startsWith("Arrow")) {
        hideHandle(state);
    }
}

function listenWindowKeydown(keys: Window | null, handler: (event: KeyboardEvent) => void): Disposer {
    if (keys === null) {
        return combineDisposers();
    }
    return listenCapture<KeyboardEvent>(keys, "keydown", handler);
}

function handleDocMouseUpWithStop(state: DragHandleState, scroll: HandleScroll, event: MouseEvent): void {
    scroll.stop();
    handleDocMouseUp(state, event);
}

function registerListeners(state: DragHandleState, scroll: HandleScroll, grabSelected?: GrabSelected): () => void {
    const keys = document.defaultView;
    const onDocUpdate = (): void => handleEditorUpdate(state);
    state.editor.on("update", onDocUpdate);
    return combineDisposers(
        () => scroll.stop(),
        listen<MouseEvent>(document, "mousemove", (event) => handleMouseMove(state, event)),
        listen<MouseEvent>(state.handle, "mousedown", (event) => handlerMouseDown(state, event, grabSelected)),
        listen<MouseEvent>(document, "mousemove", (event) => handleDocMouseMoveWithScroll(state, scroll, event)),
        listen<MouseEvent>(document, "mouseup", (event) => handleDocMouseUpWithStop(state, scroll, event)),
        () => state.editor.off("update", onDocUpdate),
        listenWindowKeydown(keys, (event) => handleGlobalKeyDown(state, scroll, event)),
        removeElements(state.handle, state.indicator, state.ghost),
    );
}

function registerDragHandle(editor: Editor, grabSelected?: GrabSelected): () => void {
    const state = createState(editor);
    const scroll = createHandleScroll((event) => handleDocMouseMove(state, event));
    return registerListeners(state, scroll, grabSelected);
}

export { registerDragHandle };
