import type { Editor } from "@tiptap/core";
import { Paragraph } from "@tiptap/extension-paragraph";
import { outdentText } from "../editor/indent";

const textGhostText = "Press / to insert blocks";

function renderIndent({ indent }: { indent: number }): Record<string, string> {
    if (indent > 0) {
        return { style: `margin-left: ${indent * 1.4}em` };
    }
    return {};
}

const indentAttribute = {
    default: 0,
    renderHTML: renderIndent,
};

function textBackspace(editor: Editor): boolean {
    const { state } = editor;
    const { $from, empty } = state.selection;
    if (!empty || $from.parent.type.name !== "paragraph" || $from.parent.content.size > 0) {
        return false;
    }
    if (($from.parent.attrs.indent ?? 0) <= 0) {
        return false;
    }
    return outdentText(editor);
}

function textShortcuts(editor: Editor): Record<string, () => boolean> {
    return {
        Backspace: () => textBackspace(editor),
    };
}

const Text = Paragraph.extend({
    addAttributes() {
        return { ...this.parent?.(), indent: indentAttribute };
    },
    addKeyboardShortcuts() {
        return textShortcuts(this.editor);
    },
});

export { Text, textGhostText };
