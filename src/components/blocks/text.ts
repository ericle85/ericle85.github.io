import { Paragraph } from "@tiptap/extension-paragraph";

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
});
