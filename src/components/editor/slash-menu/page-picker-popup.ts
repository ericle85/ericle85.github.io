import type { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { createMenuPopup, renderMenu } from "./menu-popup";
import { activeViews, type PageChoice, type PickerState } from "./page-picker-core";

interface PickerPopup {
    sync: (state: PickerState, choices: PageChoice[] | false) => void;
    move: (delta: number) => void;
    choose: () => void;
}

interface PickerMenu {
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

function closePopup(menu: PickerMenu): void {
    if (!menu.popup) {
        return;
    }
    menu.popup.remove();
    menu.popup = null;
    document.removeEventListener("mousedown", menu.onOutside, true);
    activeViews.delete(menu.editor.view);
}

function renderPopup(menu: PickerMenu): void {
    if (!menu.popup) {
        return;
    }
    renderMenu({ popup: menu.popup, entries: menu.choices, activeIndex: menu.activeIndex, onSelect: menu.onChoose });
    positionPopup(menu.editor.view, menu.popup);
}

function openPopup(menu: PickerMenu): void {
    menu.popup = createMenuPopup();
    document.body.append(menu.popup);
    document.addEventListener("mousedown", menu.onOutside, true);
    activeViews.add(menu.editor.view);
}

function choiceDiffers(choice: PageChoice, existing: PageChoice | undefined): boolean {
    if (!existing) {
        return true;
    }
    return choice.slug !== existing.slug || choice.title !== existing.title;
}

function sameChoices(left: PageChoice[], right: PageChoice[]): boolean {
    return left.length === right.length && !left.some((choice, index) => choiceDiffers(choice, right[index]));
}

function syncPopup(menu: PickerMenu, state: PickerState, choices: PageChoice[] | false): void {
    if (!choices) {
        closePopup(menu);
        menu.lastQuery = "";
        menu.activeIndex = 0;
        return;
    }
    const queryChanged = state.query !== menu.lastQuery;
    const choicesChanged = !sameChoices(menu.choices, choices);
    menu.lastQuery = state.query;
    menu.choices = choices;
    menu.activeIndex = Math.min(menu.activeIndex, Math.max(0, choices.length - 1));
    if (queryChanged) {
        menu.activeIndex = 0;
    }
    const wasOpen = menu.popup !== null;
    if (!wasOpen) {
        openPopup(menu);
    }
    if (!wasOpen || queryChanged || choicesChanged) {
        renderPopup(menu);
    }
}

function movePopup(menu: PickerMenu, delta: number): void {
    if (menu.choices.length === 0) {
        return;
    }
    menu.activeIndex = (menu.activeIndex + delta + menu.choices.length) % menu.choices.length;
    renderPopup(menu);
}

function chooseActive(menu: PickerMenu): void {
    const choice = menu.choices[menu.activeIndex];
    if (choice) {
        menu.onChoose(choice);
    }
}

function handleOutsideClick(menu: PickerMenu, event: MouseEvent, close: () => void): void {
    if (menu.popup && !menu.popup.contains(event.target as Node)) {
        close();
    }
}

function createPickerPopup(editor: Editor, onChoose: (choice: PageChoice) => void, close: () => void): PickerPopup {
    const menu: PickerMenu = {
        editor,
        popup: null,
        choices: [],
        activeIndex: 0,
        lastQuery: "",
        onChoose,
        onOutside: (event) => handleOutsideClick(menu, event, close),
    };
    return {
        sync: (state, choices) => syncPopup(menu, state, choices),
        move: (delta) => movePopup(menu, delta),
        choose: () => chooseActive(menu),
    };
}

export { createPickerPopup };
