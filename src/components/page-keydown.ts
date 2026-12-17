import type { Editor } from "@tiptap/core";
import type { RefObject } from "react";
import { combineDisposers, listen, listenCapture } from "../lib/dom";
import { indentText, outdentText } from "./editor/indent";
import { isSlashMenuOpen } from "./slash-menu/slash-menu";

function canIndent(editor: Editor): boolean {
    if (isSlashMenuOpen() || !editor.isFocused) {
        return false;
    }
    const { $from } = editor.state.selection;
    if ($from.parent.type.name !== "paragraph") {
        return false;
    }
    if (!editor.isActive("listItem")) {
        return true;
    }
    const depth = $from.depth - 1;
    return depth > 0 && $from.node(depth).type.name === "listItem" && $from.index(depth) > 0;
}

function indentOrOutdent(event: KeyboardEvent, editor: Editor) {
    event.preventDefault();
    if (event.shiftKey) {
        outdentText(editor);
        return;
    }
    indentText(editor);
}

function handleGlobalKeydown(event: KeyboardEvent, editor: RefObject<Editor | null>) {
    if (event.key !== "Tab") {
        return;
    }
    const liveEditor = editor.current;
    if (!liveEditor) {
        return;
    }
    if (canIndent(liveEditor)) {
        indentOrOutdent(event, liveEditor);
        return;
    }
    if (!liveEditor.isActive("listItem")) {
        event.preventDefault();
    }
}

function handlePageSelectAll(event: KeyboardEvent, container: HTMLElement | null): boolean {
    if (!container) {
        return false;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "a") {
        return false;
    }
    const { target } = event;
    if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable='true']")) {
        return false;
    }
    const selection = globalThis.getSelection();
    if (!selection) {
        return false;
    }
    event.preventDefault();
    const range = container.ownerDocument.createRange();
    range.selectNodeContents(container);
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
}

function selectAllInPage(event: KeyboardEvent): void {
    handlePageSelectAll(event, document.querySelector<HTMLElement>(".page-content"));
}

function exitOnEscape(event: KeyboardEvent, exitEditing: () => void): void {
    if (event.key === "Escape" && !event.defaultPrevented && !isSlashMenuOpen()) {
        exitEditing();
    }
}

function attachKeydownHandler(
    isEditing: boolean,
    editor: RefObject<Editor | null>,
    exitEditing: () => void,
): () => void {
    if (!isEditing) {
        return listenCapture<KeyboardEvent>(globalThis, "keydown", selectAllInPage);
    }
    return combineDisposers(
        listenCapture<KeyboardEvent>(globalThis, "keydown", (event) => handleGlobalKeydown(event, editor)),
        listen<KeyboardEvent>(globalThis, "keydown", (event) => exitOnEscape(event, exitEditing)),
    );
}

export { attachKeydownHandler, handlePageSelectAll };
