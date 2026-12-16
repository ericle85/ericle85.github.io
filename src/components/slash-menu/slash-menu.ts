import type { Editor, Range } from "@tiptap/core";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Slice } from "@tiptap/pm/model";
import type { Plugin, Transaction } from "@tiptap/pm/state";
import { Suggestion, exitSuggestion, type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import { filterSlashItems, slashItems, type SlashItem } from "./slash-menu-items";

interface MenuState {
    popup: HTMLDivElement | null;
    items: SlashItem[];
    activeIndex: number;
    currentProps: SuggestionProps<SlashItem> | null;
    unmount: (() => void) | null;
}

let openMenus = 0;

function isSlashMenuOpen(): boolean {
    return openMenus > 0;
}

function itemClassName(active: boolean): string {
    if (active) {
        return "slash-item active";
    }
    return "slash-item";
}

function footerElement(): HTMLDivElement {
    const footer = document.createElement("div");
    footer.className = "slash-footer";
    const label = document.createElement("span");
    label.textContent = "Close menu";
    const key = document.createElement("span");
    key.className = "slash-key";
    key.textContent = "esc";
    footer.append(label, key);
    return footer;
}

function itemButton(state: MenuState, index: number): HTMLButtonElement {
    const item = state.items[index]!;
    const button = document.createElement("button");
    button.type = "button";
    button.className = itemClassName(index === state.activeIndex);
    const title = document.createElement("span");
    title.className = "slash-item-title";
    title.textContent = item.title;
    button.append(title);
    if (item.hint) {
        const hint = document.createElement("span");
        hint.className = "slash-item-hint";
        hint.textContent = item.hint;
        button.append(hint);
    }
    button.addEventListener("click", () => state.currentProps?.command(item));
    return button;
}

function renderList(state: MenuState): void {
    const { popup, currentProps } = state;
    if (!popup || !currentProps) {
        return;
    }
    popup.innerHTML = "";
    for (let index = 0; index < state.items.length; index += 1) {
        popup.append(itemButton(state, index));
    }
    popup.append(footerElement());
}

function createMenuPopup(): HTMLDivElement {
    const popup = document.createElement("div");
    popup.className = "slash-menu";
    popup.addEventListener("mousedown", (event) => event.preventDefault());
    return popup;
}

function handleStart(state: MenuState, props: SuggestionProps<SlashItem>): void {
    openMenus += 1;
    state.currentProps = props;
    state.items = props.items;
    state.activeIndex = 0;
    const popup = createMenuPopup();
    state.popup = popup;
    state.unmount = props.mount(popup);
    renderList(state);
}

function handleUpdate(state: MenuState, props: SuggestionProps<SlashItem>): void {
    state.currentProps = props;
    state.items = props.items;
    if (state.activeIndex >= state.items.length) {
        state.activeIndex = Math.max(0, state.items.length - 1);
    }
    renderList(state);
}

function moveActive(state: MenuState, delta: number): void {
    if (state.items.length === 0) {
        return;
    }
    state.activeIndex = (state.activeIndex + delta + state.items.length) % state.items.length;
    renderList(state);
}

function runActive(state: MenuState): boolean {
    const item = state.items[state.activeIndex];
    if (!item || !state.currentProps) {
        return false;
    }
    state.currentProps.command(item);
    return true;
}

function handleKeyDown(state: MenuState, props: SuggestionKeyDownProps): boolean {
    if (!state.popup) {
        return false;
    }
    const { key } = props.event;
    if (key === "ArrowUp") {
        moveActive(state, -1);
        return true;
    }
    if (key === "ArrowDown") {
        moveActive(state, 1);
        return true;
    }
    if (key === "Enter") {
        return runActive(state);
    }
    if (key === "Escape") {
        exitSuggestion(props.view);
        return true;
    }
    return false;
}

function handleExit(state: MenuState): void {
    openMenus = Math.max(0, openMenus - 1);
    state.unmount?.();
    state.popup?.remove();
    state.popup = null;
    state.currentProps = null;
    state.unmount = null;
}

function pickSlashItem(target: Editor, range: Range, item: SlashItem): void {
    target.chain().focus().deleteRange(range).run();
    item.action(target);
}

function createRenderer(state: MenuState) {
    return {
        onStart: (props: SuggestionProps<SlashItem>) => handleStart(state, props),
        onUpdate: (props: SuggestionProps<SlashItem>) => handleUpdate(state, props),
        onKeyDown: (props: SuggestionKeyDownProps) => handleKeyDown(state, props),
        onExit: () => handleExit(state),
    };
}

function transactionInsertedSlash(transaction: Transaction): boolean {
    return transaction.steps.some((step) => {
        const slice = (step as { slice?: Slice }).slice;
        return slice !== undefined && slice.content.textBetween(0, slice.content.size).includes("/");
    });
}

function typedSlashTransaction(transaction: Transaction): boolean {
    if (transaction.getMeta("uiEvent") !== undefined) {
        return false;
    }
    if (isHistoryTransaction(transaction)) {
        return false;
    }
    return transactionInsertedSlash(transaction);
}

function resolveCurrentSlug(source: string | (() => string)): string {
    if (typeof source === "function") {
        return source();
    }
    return source;
}

function createSlashMenuExtension(editor: Editor, currentSlug: string | (() => string)): Plugin {
    const state: MenuState = {
        popup: null,
        items: [],
        activeIndex: 0,
        currentProps: null,
        unmount: null,
    };
    return Suggestion({
        editor,
        char: "/",
        shouldShow: ({ transaction }) => state.popup !== null || typedSlashTransaction(transaction),
        items: ({ query }) => filterSlashItems(slashItems(resolveCurrentSlug(currentSlug)), query),
        command: ({ editor: target, range, props }) => pickSlashItem(target, range, props),
        render: () => createRenderer(state),
    });
}

function registerSlashMenu(editor: Editor, currentSlug: string | (() => string)): void {
    editor.registerPlugin(createSlashMenuExtension(editor, currentSlug), (plugin, plugins) => [plugin, ...plugins]);
}

export { filterSlashItems, slashItems } from "./slash-menu-items";
export type { SlashItem } from "./slash-menu-items";
export { isSlashMenuOpen, registerSlashMenu };
