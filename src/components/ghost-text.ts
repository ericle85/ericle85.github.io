import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export const GhostText = Extension.create({
	name: "ghostText",

	addProseMirrorPlugins() {
		return [
			new Plugin({
				key: new PluginKey("ghostText"),
				props: {
					decorations: ({ doc, selection }) => {
						if (!(selection instanceof TextSelection))
							return DecorationSet.empty;
						const decorations: Decoration[] = [];
						doc.descendants((node, pos, parent) => {
							if (!node.isTextblock || node.content.size > 0) return;
							if (
								selection.$from.pos < pos ||
								selection.$from.pos > pos + node.nodeSize
							)
								return;
							let ghost: string;
							if (node.type.name === "heading") {
								ghost = `Heading ${node.attrs.level}`;
							} else if (parent?.type.name === "listItem") {
								ghost = "List";
							} else {
								ghost = "Press / to insert blocks";
							}
							decorations.push(
								Decoration.node(pos, pos + node.nodeSize, {
									"data-ghost": ghost,
								}),
							);
						});
						return DecorationSet.create(doc, decorations);
					},
				},
			}),
		];
	},
});
