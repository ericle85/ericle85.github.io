import type { Editor } from "@tiptap/core";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { addPage } from "../../../lib/store";
import {
    applyPickerTransaction,
    currentBlockPos,
    filterPageChoices,
    inactiveState,
    pagePickerKey,
    pagePickerState,
    type PageChoice,
    type PickerMeta,
    type PickerState,
} from "./page-picker-core";
import { createPickerPopup } from "./page-picker-popup";
import { insertSubpageLink } from "./subpage-insert";

interface Controller {
    open: (currentSlug: string) => void;
    close: () => void;
    sync: (state: PickerState) => void;
    move: (delta: number) => void;
    choose: () => void;
    typeText: (text: string) => void;
    backspace: () => void;
}

const controllers = new WeakMap<Editor, Controller>();
const keys: Record<string, (controller: Controller) => void> = {
    ArrowUp: (controller) => controller.move(-1),
    ArrowDown: (controller) => controller.move(1),
    Enter: (controller) => controller.choose(),
    Escape: (controller) => controller.close(),
    Backspace: (controller) => controller.backspace(),
};

function handleKey(controller: Controller, event: KeyboardEvent): boolean {
    const action = keys[event.key];
    if (!action) {
        return false;
    }
    action(controller);
    return true;
}

function dispatchMeta(editor: Editor, meta: PickerMeta): void {
    const tr = editor.state.tr.setMeta(pagePickerKey, meta).setMeta("addToHistory", false);
    editor.view.dispatch(tr);
}

function insertChoice(editor: Editor, currentSlug: string, choice: PageChoice): void {
    if (choice.kind === "existing") {
        insertSubpageLink(editor, choice.slug);
        return;
    }
    insertSubpageLink(editor, addPage(currentSlug).slug);
}

function choicesFor(state: PickerState, currentSlug: string): PageChoice[] | false {
    if (!state.active) {
        return false;
    }
    return filterPageChoices(state.query, currentSlug);
}

function typeQuery(editor: Editor, state: PickerState, text: string): void {
    dispatchMeta(editor, { type: "query", query: state.query + text });
}

function backspaceQuery(editor: Editor, state: PickerState): void {
    if (state.query.length === 0) {
        dispatchMeta(editor, { type: "close" });
        return;
    }
    dispatchMeta(editor, { type: "query", query: state.query.slice(0, -1) });
}

function createController(editor: Editor): Controller {
    let currentSlug = "";
    let latestState: PickerState = inactiveState;
    const close = (): void => dispatchMeta(editor, { type: "close" });
    const choose = (choice: PageChoice): void => {
        close();
        insertChoice(editor, currentSlug, choice);
    };
    const popup = createPickerPopup(editor, choose, close);
    const sync = (state: PickerState): void => {
        latestState = state;
        popup.sync(state, choicesFor(state, currentSlug));
    };
    const open = (slug: string): void => {
        currentSlug = slug;
        dispatchMeta(editor, { type: "open", blockPos: currentBlockPos(editor.state) });
    };
    return {
        open,
        close,
        sync,
        move: popup.move,
        choose: popup.choose,
        typeText: (text) => typeQuery(editor, latestState, text),
        backspace: () => backspaceQuery(editor, latestState),
    };
}

function handlePickerKey(view: EditorView, event: KeyboardEvent, controller: Controller): boolean {
    const state = pagePickerState(view.state);
    if (!state?.active) {
        return false;
    }
    return handleKey(controller, event);
}

function handlePickerText(view: EditorView, text: string, controller: Controller): boolean {
    const state = pagePickerState(view.state);
    if (!state?.active) {
        return false;
    }
    controller.typeText(text);
    return true;
}

function syncFromView(controller: Controller, view: EditorView): void {
    const state = pagePickerKey.getState(view.state);
    if (state) {
        controller.sync(state);
    }
}

function pickerProps(controller: Controller) {
    const handleKeyDown = (view: EditorView, event: KeyboardEvent): boolean => handlePickerKey(view, event, controller);
    const handleTextInput = (
        view: EditorView,
        ...rest: [number, number, string, (transaction: Transaction) => void]
    ): boolean => handlePickerText(view, rest[2], controller);
    return { handleKeyDown, handleTextInput };
}

function pickerView(controller: Controller) {
    const update = (view: EditorView): void => syncFromView(controller, view);
    const destroy = (): void => controller.sync(inactiveState);
    return { update, destroy };
}

interface PickerPluginState {
    init: () => PickerState;
    apply: (tr: Transaction, previous: PickerState) => PickerState;
}

function pickerPlugin(controller: Controller): Plugin<PickerState> {
    const state: PickerPluginState = {
        init: () => inactiveState,
        apply: (tr, previous) => applyPickerTransaction(tr, previous),
    };
    return new Plugin<PickerState>({
        key: pagePickerKey,
        state,
        props: pickerProps(controller),
        view: () => pickerView(controller),
    });
}

function registerPagePicker(editor: Editor): void {
    if (controllers.has(editor)) {
        return;
    }
    const controller = createController(editor);
    controllers.set(editor, controller);
    editor.registerPlugin(pickerPlugin(controller), (registered, plugins) => [registered, ...plugins]);
}

function openPagePicker(editor: Editor, currentSlug: string): void {
    registerPagePicker(editor);
    controllers.get(editor)?.open(currentSlug);
}

export { filterPageChoices, isPagePickerOpen, pagePickerState } from "./page-picker-core";
export type { PageChoice } from "./page-picker-core";
export { openPagePicker, registerPagePicker };
