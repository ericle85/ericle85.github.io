import type { Editor } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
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
import { addPage } from "../../lib/store";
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

function handleKey(controller: Controller, event: KeyboardEvent): boolean {
    if (event.key === "ArrowUp") {
        controller.move(-1);
        return true;
    }
    if (event.key === "ArrowDown") {
        controller.move(1);
        return true;
    }
    if (event.key === "Enter") {
        controller.choose();
        return true;
    }
    if (event.key === "Escape") {
        controller.close();
        return true;
    }
    if (event.key === "Backspace") {
        controller.backspace();
        return true;
    }
    return false;
}

function createController(editor: Editor): Controller {
    let currentSlug = "";
    let latestState: PickerState = inactiveState;
    const dispatchMeta = (meta: PickerMeta): void => {
        const tr = editor.state.tr.setMeta(pagePickerKey, meta).setMeta("addToHistory", false);
        editor.view.dispatch(tr);
    };
    const close = () => dispatchMeta({ type: "close" });
    const choose = (choice: PageChoice): void => {
        close();
        if (choice.kind === "existing") {
            insertSubpageLink(editor, choice.slug);
            return;
        }
        insertSubpageLink(editor, addPage(currentSlug).slug);
    };
    const popup = createPickerPopup(editor, choose, close);
    return {
        open: (slug) => {
            currentSlug = slug;
            dispatchMeta({ type: "open", blockPos: currentBlockPos(editor.state) });
        },
        close,
        sync: (state) => {
            latestState = state;
            popup.sync(state, state.active && filterPageChoices(state.query, currentSlug));
        },
        move: popup.move,
        choose: popup.choose,
        typeText: (text) => dispatchMeta({ type: "query", query: latestState.query + text }),
        backspace: () => {
            if (latestState.query.length === 0) {
                dispatchMeta({ type: "close" });
                return;
            }
            dispatchMeta({ type: "query", query: latestState.query.slice(0, -1) });
        },
    };
}

function pickerPlugin(controller: Controller): Plugin<PickerState> {
    return new Plugin<PickerState>({
        key: pagePickerKey,
        state: {
            init: () => inactiveState,
            apply: (tr, previous) => applyPickerTransaction(tr, previous),
        },
        props: {
            handleKeyDown: (view, event) => {
                const state = pagePickerState(view.state);
                if (!state?.active) {
                    return false;
                }
                return handleKey(controller, event);
            },
            handleTextInput: (view, ...rest) => {
                const state = pagePickerState(view.state);
                if (!state?.active) {
                    return false;
                }
                controller.typeText(rest[2]);
                return true;
            },
        },
        view: () => ({
            update: (view) => {
                const state = pagePickerKey.getState(view.state);
                if (state) {
                    controller.sync(state);
                }
            },
            destroy: () => {
                controller.sync(inactiveState);
            },
        }),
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
