import type { Editor } from "@tiptap/core";
import type { RefObject } from "react";
import { combineDisposers, listen, listenCapture } from "../lib/dom";
import { indentBlock, outdentBlock } from "./editor/blocks/block-operations";
import { isSlashMenuOpen } from "./editor/slash-menu/slash-menu";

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

function indentOrOutdent(event: KeyboardEvent, editor: Editor): void {
    event.preventDefault();
    if (event.shiftKey) {
        outdentBlock(editor);
        return;
    }
    indentBlock(editor);
}

function handleEditingKeydown(event: KeyboardEvent, editor: RefObject<Editor | null>): void {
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

const EDITABLE_SELECTOR = "input, textarea, select, [contenteditable='true']";

function isSelectAllShortcut(event: KeyboardEvent): boolean {
    return (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "a";
}

function isEditableTarget(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && target.closest(EDITABLE_SELECTOR) !== null;
}

function handlePageSelectAll(event: KeyboardEvent, container: HTMLElement | null): boolean {
    if (!container || !isSelectAllShortcut(event) || isEditableTarget(event.target)) {
        return false;
    }
    const selection = globalThis.getSelection();
    if (!selection) {
        return false;
    }
    const range = container.ownerDocument.createRange();
    range.selectNodeContents(container);
    selection.removeAllRanges();
    selection.addRange(range);
    event.preventDefault();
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
        listenCapture<KeyboardEvent>(globalThis, "keydown", (event) => handleEditingKeydown(event, editor)),
        listen<KeyboardEvent>(globalThis, "keydown", (event) => exitOnEscape(event, exitEditing)),
    );
}

export { attachKeydownHandler, handlePageSelectAll };
