import type { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import {
    activeViews,
    filterPageChoices,
    pagePickerKey,
    type PageChoice,
    type PickerMeta,
    type PickerState,
} from "./page-picker-core";
import { createMenuPopup, footerElement, menuItemButton } from "./menu-popup";

interface SyncOptions {
    state: PickerState;
    currentSlug: string;
    onChoose: (index: number) => void;
}

interface PickerPopup {
    sync: (options: SyncOptions) => void;
    move: (delta: number) => void;
    activeIndex: () => number;
}

interface PopupContext {
    editor: Editor;
    popup: HTMLDivElement | null;
    choices: PageChoice[];
    activeIndex: number;
    lastQuery: string;
    lastBlockPos: number;
    onChoose: (index: number) => void;
    onOutside: (event: MouseEvent) => void;
}

function positionPopup(view: EditorView, popup: HTMLDivElement): void {
    try {
        const rect = view.coordsAtPos(view.state.selection.from);
        popup.style.position = "fixed";
        popup.style.left = `${Math.max(4, Math.min(rect.left, globalThis.innerWidth - 260))}px`;
        popup.style.top = `${Math.min(rect.bottom + 4, globalThis.innerHeight - 120)}px`;
    } catch {
        popup.style.position = "fixed";
        popup.style.left = "20px";
        popup.style.top = "20px";
    }
}

function dispatchMeta(editor: Editor, meta: PickerMeta): void {
    const tr = editor.state.tr.setMeta(pagePickerKey, meta).setMeta("addToHistory", false);
    editor.view.dispatch(tr);
}

function handleOutsideDown(ctx: PopupContext, event: MouseEvent): void {
    if (!ctx.popup || ctx.popup.contains(event.target as Node)) {
        return;
    }
    dispatchMeta(ctx.editor, { type: "close" });
}

function closePopup(ctx: PopupContext): void {
    if (!ctx.popup) {
        return;
    }
    ctx.popup.remove();
    ctx.popup = null;
    document.removeEventListener("mousedown", ctx.onOutside, true);
    activeViews.delete(ctx.editor.view);
}

function renderPopup(ctx: PopupContext): void {
    if (!ctx.popup) {
        return;
    }
    ctx.popup.innerHTML = "";
    for (let index = 0; index < ctx.choices.length; index += 1) {
        const choice = ctx.choices[index]!;
        ctx.popup.append(
            menuItemButton({
                title: choice.title,
                active: index === ctx.activeIndex,
                onClick: () => ctx.onChoose(index),
            }),
        );
    }
    ctx.popup.append(footerElement());
    positionPopup(ctx.editor.view, ctx.popup);
}

function openPopup(ctx: PopupContext): void {
    ctx.popup = createMenuPopup();
    document.body.append(ctx.popup);
    document.addEventListener("mousedown", ctx.onOutside, true);
    activeViews.add(ctx.editor.view);
}

function syncPopup(ctx: PopupContext, options: SyncOptions): void {
    const { state, currentSlug, onChoose } = options;
    if (!state.active) {
        closePopup(ctx);
        ctx.lastQuery = "";
        ctx.lastBlockPos = -1;
        return;
    }
    ctx.onChoose = onChoose;
    const queryChanged = state.query !== ctx.lastQuery;
    const blockChanged = state.blockPos !== ctx.lastBlockPos;
    ctx.lastQuery = state.query;
    ctx.lastBlockPos = state.blockPos;
    ctx.choices = filterPageChoices(state.query, currentSlug);
    if (ctx.activeIndex >= ctx.choices.length) {
        ctx.activeIndex = Math.max(0, ctx.choices.length - 1);
    }
    if (queryChanged) {
        ctx.activeIndex = 0;
    }
    const wasOpen = ctx.popup !== null;
    if (!ctx.popup) {
        openPopup(ctx);
    }
    if (!wasOpen || queryChanged || blockChanged) {
        renderPopup(ctx);
    }
}

function movePopup(ctx: PopupContext, delta: number): void {
    if (ctx.choices.length === 0) {
        return;
    }
    ctx.activeIndex = (ctx.activeIndex + delta + ctx.choices.length) % ctx.choices.length;
    renderPopup(ctx);
}

function createPickerPopup(editor: Editor): PickerPopup {
    const ctx: PopupContext = {
        editor,
        popup: null,
        choices: [],
        activeIndex: 0,
        lastQuery: "",
        lastBlockPos: -1,
        onChoose: () => 0,
        onOutside: (event) => handleOutsideDown(ctx, event),
    };
    return {
        sync: (options) => syncPopup(ctx, options),
        move: (delta) => movePopup(ctx, delta),
        activeIndex: () => ctx.activeIndex,
    };
}

export { createPickerPopup };
export type { PickerPopup, SyncOptions };
