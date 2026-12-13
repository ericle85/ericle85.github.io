import { Node } from "@tiptap/core";
import { getTitle } from "../lib/store";

export const Subpage = Node.create({
	name: "subpage",
	group: "block",
	atom: true,

	addAttributes() {
		return {
			slug: { default: null },
		};
	},

	parseHTML() {
		return [
			{
				tag: "a[data-subpage]",
				getAttrs: (element) => ({
					slug: (element as HTMLElement).getAttribute("data-subpage"),
				}),
			},
		];
	},

	renderHTML({ node, HTMLAttributes }) {
		return [
			"a",
			{
				...HTMLAttributes,
				href: `/${node.attrs.slug}`,
				"data-subpage": node.attrs.slug,
			},
			getTitle(node.attrs.slug),
		];
	},

	renderText({ node }) {
		return getTitle(node.attrs.slug);
	},
});
