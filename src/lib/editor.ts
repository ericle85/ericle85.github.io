import type { Editor } from "@tiptap/core";

export function insertBlockAtTop(editor: Editor) {
	editor
		.chain()
		.insertContentAt({ from: 0, to: 0 }, { type: "paragraph" })
		.setTextSelection(1)
		.focus()
		.run();
}
