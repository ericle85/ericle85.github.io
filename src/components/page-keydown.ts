import type { Editor } from "@tiptap/core";
import type { RefObject } from "react";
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

function attachKeydownHandler(
    isEditing: boolean,
    editor: RefObject<Editor | null>,
    exitEditing: () => void,
): () => void {
    if (!isEditing) {
        const onSelectAll = (event: KeyboardEvent) => {
            handlePageSelectAll(event, document.querySelector<HTMLElement>(".page-content"));
        };
        globalThis.addEventListener("keydown", onSelectAll, true);
        return () => globalThis.removeEventListener("keydown", onSelectAll, true);
    }
    const onKeyDown = (event: KeyboardEvent) => handleGlobalKeydown(event, editor);
    const onEscape = (event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.defaultPrevented && !isSlashMenuOpen()) {
            exitEditing();
        }
    };
    globalThis.addEventListener("keydown", onKeyDown, true);
    globalThis.addEventListener("keydown", onEscape);
    return () => {
        globalThis.removeEventListener("keydown", onKeyDown, true);
        globalThis.removeEventListener("keydown", onEscape);
    };
}

export { attachKeydownHandler, handlePageSelectAll };
