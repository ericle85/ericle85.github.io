import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

function insertBlockAtTop(editor: Editor): void {
    editor.chain().insertContentAt({ from: 0, to: 0 }, { type: "paragraph" }).setTextSelection(1).focus().run();
}

function insertParagraphAtEnd(editor: Editor): void {
    const { doc, schema, tr } = editor.state;
    const last = doc.lastChild;
    if (last?.type.name === "paragraph" && last.content.size === 0) {
        tr.setSelection(TextSelection.create(doc, doc.content.size - 1));
        editor.view.dispatch(tr);
        editor.view.focus();
        return;
    }
    const end = doc.content.size;
    tr.insert(end, schema.nodes.paragraph!.create());
    tr.setSelection(TextSelection.create(tr.doc, end + 1));
    editor.view.dispatch(tr);
    editor.view.focus();
}

export { insertBlockAtTop, insertParagraphAtEnd };
