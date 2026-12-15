import type { Editor } from "@tiptap/core";

function insertBlockAtTop(editor: Editor): void {
    editor.chain().insertContentAt({ from: 0, to: 0 }, { type: "paragraph" }).setTextSelection(1).focus().run();
}

export { insertBlockAtTop };
