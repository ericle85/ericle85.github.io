import type { Editor, JSONContent } from "@tiptap/core";
import { type Fragment, Slice } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { blockEls, deleteSelected, selectedIndices } from "./block-selection";
import { insertInList } from "./block-clipboard-list";
import { selectedRows, selectionRows, wrapRows } from "./selection-rows";

const BLOCKS_MIME = "application/x-tiptap-blocks+json";

function selectedFragment(editor: Editor): Fragment | null {
    const indices = selectedIndices(editor);
    if (indices.length === 0) {
        return null;
    }
    const rows = selectedRows(selectionRows(editor.state.doc), indices);
    if (rows.length === 0) {
        return null;
    }
    return wrapRows(rows);
}

function onCopy(editor: Editor, event: ClipboardEvent): void {
    const fragment = selectedFragment(editor);
    if (!fragment || !event.clipboardData) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    const doc = editor.schema.topNodeType.create(null, fragment);
    const serialized = editor.view.serializeForClipboard(Slice.maxOpen(fragment));
    event.clipboardData.setData(BLOCKS_MIME, JSON.stringify(doc.toJSON()));
    event.clipboardData.setData("text/plain", serialized.text);
    event.clipboardData.setData("text/html", serialized.dom.innerHTML);
}

function parseJson(raw: string): JSONContent | null {
    try {
        return JSON.parse(raw) as JSONContent;
    } catch {
        return null;
    }
}

function parseBlocks(editor: Editor, raw: string): Fragment | null {
    const json = parseJson(raw);
    if (!json || json.type !== editor.schema.topNodeType.name || !Array.isArray(json.content)) {
        return null;
    }
    try {
        const node = editor.schema.nodeFromJSON(json);
        node.check();
        return node.content;
    } catch {
        return null;
    }
}

function ownsPaste(editor: Editor, event: ClipboardEvent): boolean {
    if (selectedIndices(editor).length > 0) {
        return true;
    }
    const target = event.target as globalThis.Node | null;
    return Boolean(target && editor.view.dom.contains(target));
}

function moveSelectionOffAtom(editor: Editor): void {
    const { selection } = editor.state;
    if (!(selection instanceof NodeSelection)) {
        return;
    }
    const { $from, $to, node } = selection;
    const next = TextSelection.near($to, 1);
    if (
        node.type.name === "subpage" &&
        $from.parent.type.name === "listItem" &&
        (!(next instanceof TextSelection) || next.from < $to.pos || next.from >= $from.after(-1))
    ) {
        return;
    }
    editor.chain().focus().setTextSelection(next).run();
}

function insertPasted(editor: Editor, fragment: Fragment): void {
    if (selectedIndices(editor).length > 0) {
        deleteSelected(editor);
    }
    if (insertInList(editor, fragment)) {
        moveSelectionOffAtom(editor);
        return;
    }
    const { from, to } = editor.state.selection;
    const content = fragment.toJSON() as JSONContent[];
    editor.chain().focus().insertContentAt({ from, to }, content).run();
    moveSelectionOffAtom(editor);
}

function onPaste(editor: Editor, event: ClipboardEvent): void {
    const raw = event.clipboardData?.getData(BLOCKS_MIME);
    if (!raw || !ownsPaste(editor, event)) {
        return;
    }
    const fragment = parseBlocks(editor, raw);
    if (!fragment) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    insertPasted(editor, fragment);
}

function selectBlockDom(editor: Editor): void {
    const els = blockEls(editor);
    const nodes = selectedIndices(editor)
        .map((index) => els[index])
        .filter((el): el is HTMLElement => Boolean(el));
    const [first] = nodes;
    const last = nodes.at(-1);
    if (!first || !last) {
        return;
    }
    const selection = editor.view.dom.ownerDocument.getSelection();
    if (!selection) {
        return;
    }
    const range = editor.view.dom.ownerDocument.createRange();
    range.setStartBefore(first);
    range.setEndAfter(last);
    selection.removeAllRanges();
    selection.addRange(range);
}

function onContextMenu(editor: Editor, event: MouseEvent): void {
    const target = event.target as globalThis.Node | null;
    if (!target || !editor.view.dom.contains(target)) {
        return;
    }
    if (selectedIndices(editor).length > 0) {
        editor.view.dom.focus({ preventScroll: true });
        selectBlockDom(editor);
        return;
    }
    if (!editor.state.selection.empty) {
        editor.view.dom.focus({ preventScroll: true });
        return;
    }
    const coords = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
    if (!coords) {
        editor.view.dom.focus({ preventScroll: true });
        return;
    }
    const selection = TextSelection.near(editor.state.doc.resolve(coords.pos));
    editor.view.dom.focus({ preventScroll: true });
    editor.commands.setTextSelection({ from: selection.from, to: selection.to });
}

function registerBlockClipboard(editor: Editor): () => void {
    const copy = (event: Event) => onCopy(editor, event as ClipboardEvent);
    const paste = (event: Event) => onPaste(editor, event as ClipboardEvent);
    const contextMenu = (event: Event) => onContextMenu(editor, event as MouseEvent);
    document.addEventListener("copy", copy, true);
    document.addEventListener("paste", paste, true);
    document.addEventListener("contextmenu", contextMenu, true);
    return () => {
        document.removeEventListener("copy", copy, true);
        document.removeEventListener("paste", paste, true);
        document.removeEventListener("contextmenu", contextMenu, true);
    };
}

export { BLOCKS_MIME, registerBlockClipboard };
