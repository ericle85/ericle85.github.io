import type { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { activeViews, type PageChoice, type PickerState } from "./page-picker-core";
import { createMenuPopup, footerElement, menuItemButton } from "./menu-popup";

interface PickerPopup {
    sync: (state: PickerState, choices: PageChoice[] | false) => void;
    move: (delta: number) => void;
    choose: () => void;
}

interface PopupContext {
    editor: Editor;
    popup: HTMLDivElement | null;
    choices: PageChoice[];
    activeIndex: number;
    lastQuery: string;
    onChoose: (choice: PageChoice) => void;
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
                onClick: () => ctx.onChoose(choice),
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

function syncPopup(ctx: PopupContext, state: PickerState, choices: PageChoice[] | false): void {
    if (!choices) {
        closePopup(ctx);
        ctx.lastQuery = "";
        ctx.activeIndex = 0;
        return;
    }
    const queryChanged = state.query !== ctx.lastQuery;
    const choicesChanged =
        choices.length !== ctx.choices.length ||
        choices.some(
            (choice, index) => choice.slug !== ctx.choices[index]?.slug || choice.title !== ctx.choices[index]?.title,
        );
    ctx.lastQuery = state.query;
    ctx.choices = choices;
    ctx.activeIndex = Math.min(ctx.activeIndex, Math.max(0, choices.length - 1));
    if (queryChanged) {
        ctx.activeIndex = 0;
    }
    const wasOpen = ctx.popup !== null;
    if (!wasOpen) {
        openPopup(ctx);
    }
    if (!wasOpen || queryChanged || choicesChanged) {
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

function createPickerPopup(editor: Editor, onChoose: (choice: PageChoice) => void, close: () => void): PickerPopup {
    const ctx: PopupContext = {
        editor,
        popup: null,
        choices: [],
        activeIndex: 0,
        lastQuery: "",
        onChoose,
        onOutside: (event) => {
            if (ctx.popup && !ctx.popup.contains(event.target as Node)) {
                close();
            }
        },
    };
    return {
        sync: (state, choices) => syncPopup(ctx, state, choices),
        move: (delta) => movePopup(ctx, delta),
        choose: () => {
            const choice = ctx.choices[ctx.activeIndex];
            if (choice) {
                onChoose(choice);
            }
        },
    };
}

export { createPickerPopup };
