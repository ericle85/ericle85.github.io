import type { Editor } from "@tiptap/core";
import {
    clearCaret,
    hidePointer,
    markSelected,
    moveSelected,
    nestedDropFor,
    selectedDropIndex,
    type SelectionDrop,
} from "../editor/block-selection";
import { showDropLine, slotForY as dropSlotAtY } from "../editor/selection-rect-geometry";
import { ownRowRect, selectionRows } from "../editor/selection-rows";
import { createDragGhost, liftGhost, type MoveGhost } from "./drag-ghost";
import { collectElements, pairUnits, resolveDrop, type Drop, type Unit, unitDescriptors } from "./drag-handle-drop";
import { moveBlockMergingLists, moveListItem, moveListItemToNewList, splitListAt } from "./drag-handle-moves";
import { createDragScroll } from "./drag-scroll";

interface HandleState {
    editor: Editor;
    handle: HTMLElement;
    indicator: HTMLElement;
    ghost: HTMLElement;
    dragFrom: number;
    dragMoved: boolean;
    groupDragging: boolean;
    dragSlot: number;
    hovered: HTMLElement | null;
    moveGhost: MoveGhost | null;
}

function unitsOf(state: HandleState): Unit[] {
    return pairUnits(unitDescriptors(state.editor.state.doc), collectElements(state.editor.view.dom));
}

function boundariesOf(us: Unit[]): number[] {
    const rects = us.map((u) => u.el.getBoundingClientRect());
    return rects.slice(1).map((next, i) => (rects[i]!.bottom + next.top) / 2);
}

function slotForY(mids: number[], y: number): number {
    const idx = mids.findIndex((mid) => y <= mid);
    if (idx === -1) {
        return mids.length;
    }
    return idx;
}

function slotAtY(state: HandleState, y: number): number {
    const us = unitsOf(state);
    const slot = slotForY(boundariesOf(us), y);
    const last = us.at(-1) ?? null;
    if (last && y > last.el.getBoundingClientRect().bottom) {
        return us.length;
    }
    return slot;
}

function hideHandle(state: HandleState): void {
    state.handle.style.display = "none";
    state.hovered = null;
}

function showHandle(state: HandleState, block: HTMLElement | undefined): void {
    if (!block) {
        hideHandle(state);
        return;
    }
    const rect = ownRowRect(block);
    const host = block.closest("li")?.parentElement?.getBoundingClientRect();
    state.handle.style.display = "block";
    state.handle.style.left = `${(host ?? rect).left - state.handle.offsetWidth - 15}px`;
    const style = getComputedStyle(block);
    const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.2;
    const span = Math.min(lineHeight, rect.height || lineHeight);
    state.handle.style.top = `${rect.top + (span - state.handle.offsetHeight) / 2}px`;
    state.hovered = block;
}

function sourceIndex(state: HandleState): number {
    const pos = unitsOf(state)[state.dragFrom]?.pos;
    return selectionRows(state.editor.state.doc).findIndex((row) => row.pos === pos);
}

function specialDrop(state: HandleState, event: MouseEvent): SelectionDrop {
    return {
        slot: state.dragSlot,
        nested: nestedDropFor(state.editor, [sourceIndex(state)], event),
        copy: event.altKey,
    };
}

function updateIndicator(state: HandleState, slot: number, event: MouseEvent): void {
    const drop = specialDrop(state, event);
    const { nested, copy } = drop;
    if (nested && selectedDropIndex(state.editor, [sourceIndex(state)], drop) === null) {
        state.indicator.style.display = "none";
        return;
    }
    const units = unitsOf(state);
    if (nested || copy || resolveDrop(units, state.dragFrom, slot)) {
        showDropLine(
            state.indicator,
            units.map((unit) => unit.el),
            drop,
        );
        return;
    }
    state.indicator.style.display = "none";
}

function outsideEditor(rect: DOMRect, event: MouseEvent): boolean {
    return (
        event.clientX < rect.left - 60 ||
        event.clientX > rect.right + 40 ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
    );
}

function handleMouseMove(state: HandleState, event: MouseEvent): void {
    if (state.dragFrom >= 0 || state.groupDragging) {
        return;
    }
    const rect = state.editor.view.dom.getBoundingClientRect();
    if (outsideEditor(rect, event)) {
        hideHandle(state);
        return;
    }
    const units = unitsOf(state);
    const children = state.editor.view.dom.querySelectorAll<HTMLElement>(":scope > :is(ul, ol) li li");
    const nested = [...children].find((el) => {
        const { top, bottom } = ownRowRect(el);
        return event.clientY >= top && event.clientY < bottom;
    });
    showHandle(state, nested ?? units[Math.min(slotAtY(state, event.clientY), units.length - 1)]?.el);
}

function handleMouseDown(state: HandleState, event: MouseEvent, grabSelected?: GrabSelected): void {
    const block = state.hovered;
    if (event.button !== 0 || !block) {
        return;
    }
    if (grabSelected?.(event, block)) {
        state.groupDragging = true;
        hideHandle(state);
        return;
    }
    const index = unitsOf(state).findIndex((unit) => unit.el === block);
    if (index === -1) {
        return;
    }
    event.preventDefault();
    state.dragFrom = index;
    state.dragSlot = index;
    state.moveGhost = liftGhost(state.ghost, [block], event);
    block.classList.add("dragging");
    hideHandle(state);
    updateIndicator(state, state.dragSlot, event);
    state.moveGhost(event);
}

function handleDocMouseMove(state: HandleState, event: MouseEvent): void {
    if (state.dragFrom < 0) {
        return;
    }
    state.dragMoved = true;
    state.dragSlot = dropSlotAtY(
        unitsOf(state).map((unit) => unit.el),
        event.clientY,
    );
    updateIndicator(state, state.dragSlot, event);
    state.moveGhost?.(event);
}

function applyDrop(editor: Editor, unit: Unit, drop: Drop): void {
    if (drop === null) {
        return;
    }
    if (drop.type === "item") {
        moveListItem({ editor, fromPos: unit.pos, targetPos: drop.targetPos, after: drop.after });
        return;
    }
    if (drop.type === "newList") {
        moveListItemToNewList(editor, unit.pos, drop.targetIndex);
        return;
    }
    if (drop.type === "splitList") {
        splitListAt({ editor, listDocIndex: drop.listDocIndex, splitPos: drop.splitPos, blockFrom: unit.docIndex });
        return;
    }
    moveBlockMergingLists(editor, unit.docIndex, drop.to);
}

function resetDrag(state: HandleState, unit: Unit | undefined): void {
    state.groupDragging = false;
    unit?.el.classList.remove("dragging");
    state.indicator.style.display = "none";
    state.ghost.style.display = "none";
    state.moveGhost = null;
    state.dragFrom = -1;
    state.dragSlot = -1;
    state.dragMoved = false;
}

function handleDocMouseUp(state: HandleState, event: MouseEvent): void {
    state.groupDragging = false;
    if (state.dragFrom < 0) {
        return;
    }
    const us = unitsOf(state);
    const { dragFrom: from, dragSlot: slot, dragMoved } = state;
    const special = specialDrop(state, event);
    const index = sourceIndex(state);
    resetDrag(state, us[from]);
    if (index >= 0 && !dragMoved) {
        clearCaret(state.editor);
        hidePointer(state.editor);
        markSelected(state.editor, [index]);
    }
    if (!dragMoved) {
        return;
    }
    if (index >= 0 && (special.copy || special.nested)) {
        moveSelected(state.editor, [index], special);
        return;
    }
    const unit = us[from] ?? null;
    const drop = resolveDrop(us, from, slot);
    if (!unit || !drop) {
        return;
    }
    applyDrop(state.editor, unit, drop);
}

function createState(editor: Editor): HandleState {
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
    const dragState = { dragFrom: -1, dragMoved: false, groupDragging: false, dragSlot: -1, hovered: null };
    return { editor, handle, indicator, ghost: createDragGhost(), ...dragState, moveGhost: null };
}

type GrabSelected = (event: MouseEvent, block: HTMLElement) => boolean;

function registerDragHandle(editor: Editor, grabSelected?: GrabSelected): () => void {
    const state = createState(editor);
    const onMouseMove = (event: MouseEvent) => handleMouseMove(state, event);
    const onMouseDown = (event: MouseEvent) => handleMouseDown(state, event, grabSelected);
    const scroll = createDragScroll((event) => handleDocMouseMove(state, event));
    const onDocMouseMove = (event: MouseEvent) => {
        handleDocMouseMove(state, event);
        if (state.dragFrom >= 0) {
            scroll.update(event);
        }
    };
    const onDocMouseUp = (event: MouseEvent) => {
        scroll.stop();
        handleDocMouseUp(state, event);
    };
    const onDocUpdate = () => {
        if (state.dragFrom < 0) {
            hideHandle(state);
        }
    };
    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && state.groupDragging) {
            state.groupDragging = false;
            return;
        }
        if (event.key === "Escape" && state.dragFrom >= 0) {
            scroll.stop();
            resetDrag(state, unitsOf(state)[state.dragFrom]);
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (state.dragFrom < 0 && event.key.startsWith("Arrow")) {
            hideHandle(state);
        }
    };
    document.addEventListener("mousemove", onMouseMove);
    state.handle.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mousemove", onDocMouseMove);
    document.addEventListener("mouseup", onDocMouseUp);
    editor.on("update", onDocUpdate);
    const keys = document.defaultView;
    keys?.addEventListener("keydown", onKeyDown, true);
    return () => {
        scroll.stop();
        editor.off("update", onDocUpdate);
        keys?.removeEventListener("keydown", onKeyDown, true);
        document.removeEventListener("mousemove", onMouseMove);
        state.handle.removeEventListener("mousedown", onMouseDown);
        document.removeEventListener("mousemove", onDocMouseMove);
        document.removeEventListener("mouseup", onDocMouseUp);
        state.handle.remove();
        state.indicator.remove();
        state.ghost.remove();
    };
}

export { registerDragHandle };
