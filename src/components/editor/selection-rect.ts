import type { Editor } from "@tiptap/core";

interface DragState {
    startX: number;
    startY: number;
    dragging: boolean;
    moved: boolean;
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
    state: DragState;
    onMove: (event: Event) => void;
    onUp: (event: Event) => void;
    onDown: (event: Event) => void;
}

function createRect(): HTMLElement {
    const rect = document.createElement("div");
    rect.className = "selection-rect";
    rect.style.display = "none";
    document.body.append(rect);
    return rect;
}

function blockEls(editor: Editor): HTMLElement[] {
    return [...editor.view.dom.children] as HTMLElement[];
}

function clearHighlight(editor: Editor): void {
    for (const el of blockEls(editor)) {
        el.classList.remove("selected-block");
    }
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

function hitIndex(el: HTMLElement, i: number, box: DragBox): number[] {
    if (boxIntersects(el.getBoundingClientRect(), box)) {
        return [i];
    }
    return [];
}

function intersecting(editor: Editor, box: DragBox): number[] {
    clearHighlight(editor);
    const els = blockEls(editor);
    const indices = els.flatMap((el, i) => hitIndex(el, i, box));
    for (const i of indices) {
        els[i]?.classList.add("selected-block");
    }
    return indices;
}

function highlight(editor: Editor, rect: HTMLElement, box: DragBox): number[] {
    const left = Math.min(box.x0, box.x1);
    const top = Math.min(box.y0, box.y1);
    rect.style.left = `${left}px`;
    rect.style.top = `${top}px`;
    rect.style.width = `${Math.abs(box.x1 - box.x0)}px`;
    rect.style.height = `${Math.abs(box.y1 - box.y0)}px`;
    rect.style.display = "block";
    return intersecting(editor, box);
}

function markSelected(editor: Editor, indices: number[]): void {
    clearHighlight(editor);
    const els = blockEls(editor);
    for (const i of indices) {
        els[i]?.classList.add("selected-block");
    }
}

function swallowClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
}

function cancelProseMirrorMouse(ctx: RectContext): void {
    const view = ctx.editor.view as unknown as { input: { mouseDown?: { done: () => void } } };
    view.input.mouseDown?.done();
}

function onMouseMove(ctx: RectContext, event: MouseEvent): void {
    const { state } = ctx;
    if (!state.dragging) {
        return;
    }
    const dx = Math.abs(event.clientX - state.startX) + Math.abs(event.clientY - state.startY);
    if (!state.moved && dx < 1) {
        return;
    }
    if (!state.moved) {
        state.moved = true;
        cancelProseMirrorMouse(ctx);
    }
    event.preventDefault();
    globalThis.getSelection()?.removeAllRanges();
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
    if (!state.moved) {
        clearHighlight(ctx.editor);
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

function onMouseDown(ctx: RectContext, event: MouseEvent): void {
    if (event.button !== 0) {
        return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest(".drag-handle, .slash-menu")) {
        return;
    }
    if (!target?.closest(".ProseMirror > *")) {
        ctx.editor.view.dom.blur();
        globalThis.getSelection()?.removeAllRanges();
    }
    const { state } = ctx;
    state.startX = event.clientX;
    state.startY = event.clientY;
    state.dragging = true;
    state.moved = false;
    document.addEventListener("mousemove", ctx.onMove);
    document.addEventListener("mouseup", ctx.onUp);
}

function registerSelectionRect(editor: Editor): () => void {
    const rect = createRect();
    const state: DragState = { startX: 0, startY: 0, dragging: false, moved: false };
    const ctx: RectContext = {
        editor,
        rect,
        state,
        onMove: (event) => onMouseMove(ctx, event as MouseEvent),
        onUp: (event) => onMouseUp(ctx, event as MouseEvent),
        onDown: (event) => onMouseDown(ctx, event as MouseEvent),
    };
    document.addEventListener("mousedown", ctx.onDown);
    return () => {
        document.removeEventListener("mousedown", ctx.onDown);
        document.removeEventListener("mousemove", ctx.onMove);
        document.removeEventListener("mouseup", ctx.onUp);
        rect.remove();
        if (!editor.isDestroyed) { clearHighlight(editor); }
    };
}

export { registerSelectionRect };
