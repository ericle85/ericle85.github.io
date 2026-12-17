import type { Editor, JSONContent } from "@tiptap/core";
import { type Fragment, Slice } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { deleteSelected, selectedIndices } from "./block-selection";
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

function registerBlockClipboard(editor: Editor): () => void {
    const copy = (event: Event) => onCopy(editor, event as ClipboardEvent);
    const paste = (event: Event) => onPaste(editor, event as ClipboardEvent);
    document.addEventListener("copy", copy, true);
    document.addEventListener("paste", paste, true);
    return () => {
        document.removeEventListener("copy", copy, true);
        document.removeEventListener("paste", paste, true);
    };
}

export { BLOCKS_MIME, registerBlockClipboard };
