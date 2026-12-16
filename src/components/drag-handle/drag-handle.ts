import type { Editor } from "@tiptap/core";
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
    hoverIndex: number;
    grabDX: number;
    grabDY: number;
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
    state.hoverIndex = -1;
}

function hostRectOf(unit: Unit): DOMRect | null {
    if (!unit.listType) {
        return null;
    }
    return unit.el.parentElement?.getBoundingClientRect() ?? null;
}

function showHandle(state: HandleState, index: number): void {
    const unit = unitsOf(state)[index] ?? null;
    if (!unit) {
        hideHandle(state);
        return;
    }
    const rect = unit.el.getBoundingClientRect();
    const host = hostRectOf(unit);
    state.handle.style.left = `${(host ?? rect).left - 26}px`;
    state.handle.style.top = `${rect.top + rect.height / 2}px`;
    state.handle.style.display = "block";
    state.hoverIndex = index;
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

function moveGhost(state: HandleState, x: number, y: number): void {
    state.ghost.style.left = `${x - state.grabDX}px`;
    state.ghost.style.top = `${y - state.grabDY}px`;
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
    showHandle(state, Math.min(slotAtY(state, event.clientY), unitsOf(state).length - 1));
}

function grabOffsetOf(state: HandleState, event: MouseEvent, unit: Unit): void {
    const rect = unit.el.getBoundingClientRect();
    state.grabDX = event.clientX - rect.left;
    state.grabDY = event.clientY - rect.top;
    state.ghost.style.width = `${rect.width}px`;
    state.ghost.replaceChildren(unit.el.cloneNode(true));
    unit.el.classList.add("dragging");
}

function handleMouseDown(state: HandleState, event: MouseEvent, grabSelected?: GrabSelected): void {
    const unit = unitsOf(state)[state.hoverIndex];
    if (event.button !== 0 || !unit) {
        return;
    }
    if (grabSelected?.(event, unit.docIndex)) {
        state.groupDragging = true;
        hideHandle(state);
        return;
    }
    event.preventDefault();
    state.dragFrom = state.hoverIndex;
    state.dragSlot = state.hoverIndex;
    grabOffsetOf(state, event, unit);
    hideHandle(state);
    updateIndicator(state, state.dragSlot);
    state.ghost.style.display = "block";
    moveGhost(state, event.clientX, event.clientY);
}

function handleDocMouseMove(state: HandleState, event: MouseEvent): void {
    if (state.dragFrom < 0) {
        return;
    }
    state.dragSlot = slotAtY(state, event.clientY);
    updateIndicator(state, state.dragSlot);
    moveGhost(state, event.clientX, event.clientY);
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
    const ghost = document.createElement("div");
    ghost.className = "drag-ghost ProseMirror";
    document.body.append(handle, indicator, ghost);
    handle.style.display = "none";
    indicator.style.display = "none";
    ghost.style.display = "none";
    const dragState = { dragFrom: -1, groupDragging: false, dragSlot: -1, hoverIndex: -1 };
    return { editor, handle, indicator, ghost, ...dragState, grabDX: 0, grabDY: 0 };
}

type GrabSelected = (event: MouseEvent, index: number) => boolean;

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
