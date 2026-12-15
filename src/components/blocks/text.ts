import { Paragraph } from "@tiptap/extension-paragraph";
import { outdentText } from "../indent";

export const textGhostText = "Press / to insert blocks";

export const Text = Paragraph.extend({
	addAttributes() {
		return {
			...this.parent?.(),
			indent: {
				default: 0,
				renderHTML: ({ indent }: { indent: number }) =>
					indent > 0 ? { style: `margin-left: ${indent * 1.4}em` } : {},
			},
		};
	},
	addKeyboardShortcuts() {
		return {
			Backspace: () => {
				const { state } = this.editor;
				const { $from, empty } = state.selection;
				if (
					!empty ||
					$from.parent.type.name !== "paragraph" ||
					$from.parent.content.size > 0
				)
					return false;
				if (($from.parent.attrs.indent ?? 0) <= 0) return false;
				return outdentText(this.editor);
			},
		};
	},
});
