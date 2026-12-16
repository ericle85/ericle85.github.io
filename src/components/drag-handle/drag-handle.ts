import type { Editor } from "@tiptap/core";
import { ownRowRect } from "../editor/selection-rows";
import { createDragGhost, liftGhost, type MoveGhost } from "./drag-ghost";
import { collectElements, pairUnits, resolveDrop, type Drop, type Unit, unitDescriptors } from "./drag-handle-drop";
import { moveBlockMergingLists, moveListItem, moveListItemToNewList, splitListAt } from "./drag-handle-moves";

interface HandleState {
    editor: Editor;
    handle: HTMLElement;
    indicator: HTMLElement;
    ghost: HTMLElement;
    dragFrom: number;
    groupDragging: boolean;
    dragSlot: number;
    hovered: HTMLElement | null;
    moveGhost: MoveGhost | null;
}

function unitsOf(state: HandleState): Unit[] {
    return pairUnits(unitDescriptors(state.editor.state.doc), collectElements(state.editor.view.dom));
}

function midpointOf(prev: DOMRect | null, next: DOMRect | null): number | null {
    if (!prev || !next) {
        return null;
    }
    return (prev.bottom + next.top) / 2;
}

function midpointOrEmpty(prev: DOMRect | null, next: DOMRect | null): number[] {
    const mid = midpointOf(prev, next);
    if (mid === null) {
        return [];
    }
    return [mid];
}

function boundariesOf(us: Unit[]): number[] {
    const rects = us.map((u) => u.el.getBoundingClientRect());
    return rects.slice(1).flatMap((next, i) => midpointOrEmpty(rects[i] ?? null, next));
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
    state.handle.style.left = `${(host ?? rect).left - 26}px`;
    state.handle.style.top = `${rect.top + rect.height / 2}px`;
    state.handle.style.display = "block";
    state.hovered = block;
}

function indicatorTop(slot: number, rect: DOMRect, mids: number[]): number {
    if (slot === 0) {
        return rect.top;
    }
    if (slot >= mids.length + 1) {
        return rect.bottom;
    }
    return mids[slot - 1] ?? rect.top;
}

function showIndicator(state: HandleState, slot: number): void {
    const us = unitsOf(state);
    const unit = us[Math.min(slot, us.length - 1)] ?? null;
    if (!unit) {
        return;
    }
    const rect = unit.el.getBoundingClientRect();
    const top = indicatorTop(slot, rect, boundariesOf(us));
    state.indicator.style.left = `${rect.left}px`;
    state.indicator.style.width = `${rect.width}px`;
    state.indicator.style.top = `${top}px`;
    state.indicator.style.display = "block";
}

function updateIndicator(state: HandleState, slot: number): void {
    if (resolveDrop(unitsOf(state), state.dragFrom, slot)) {
        showIndicator(state, slot);
        return;
    }
    state.indicator.style.display = "none";
}

function outsideEditor(rect: DOMRect, event: MouseEvent): boolean {
    return (
        event.clientX < rect.left - 40 ||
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
    updateIndicator(state, state.dragSlot);
    state.moveGhost(event);
}

function handleDocMouseMove(state: HandleState, event: MouseEvent): void {
    if (state.dragFrom < 0) {
        return;
    }
    state.dragSlot = slotAtY(state, event.clientY);
    updateIndicator(state, state.dragSlot);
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

function handleDocMouseUp(state: HandleState): void {
    state.groupDragging = false;
    if (state.dragFrom < 0) {
        return;
    }
    const us = unitsOf(state);
    const { dragFrom: from, dragSlot: slot } = state;
    us[from]?.el.classList.remove("dragging");
    state.indicator.style.display = "none";
    state.ghost.style.display = "none";
    state.moveGhost = null;
    state.dragFrom = -1;
    state.dragSlot = -1;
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
    const dragState = { dragFrom: -1, groupDragging: false, dragSlot: -1, hovered: null };
    return { editor, handle, indicator, ghost: createDragGhost(), ...dragState, moveGhost: null };
}

type GrabSelected = (event: MouseEvent, block: HTMLElement) => boolean;

function registerDragHandle(editor: Editor, grabSelected?: GrabSelected): () => void {
    const state = createState(editor);
    const onMouseMove = (event: MouseEvent) => handleMouseMove(state, event);
    const onMouseDown = (event: MouseEvent) => handleMouseDown(state, event, grabSelected);
    const onDocMouseMove = (event: MouseEvent) => handleDocMouseMove(state, event);
    const onDocMouseUp = () => handleDocMouseUp(state);
    const onDocUpdate = () => {
        if (state.dragFrom < 0) {
            hideHandle(state);
        }
    };
    const onKeyDown = (event: KeyboardEvent) => {
        if (state.dragFrom < 0 && event.key.startsWith("Arrow")) {
            hideHandle(state);
        }
    };
    document.addEventListener("mousemove", onMouseMove);
    state.handle.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mousemove", onDocMouseMove);
    document.addEventListener("mouseup", onDocMouseUp);
    editor.on("update", onDocUpdate);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
        editor.off("update", onDocUpdate);
        document.removeEventListener("keydown", onKeyDown, true);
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
