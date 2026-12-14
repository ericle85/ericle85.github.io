import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { BlockGhostText } from "./blocks/block";

function blockGhost(node: PMNode, parent: PMNode | null): string {
	const ghostText = (node.type.spec as { ghostText?: BlockGhostText })
		.ghostText;
	if (typeof ghostText === "function") return ghostText(node, parent);
	if (ghostText) return ghostText;
	if (node.type.name === "heading") return `Heading ${node.attrs.level}`;
	if (parent?.type.name === "listItem") return "List";
	return "Press / to insert blocks";
}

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
							decorations.push(
								Decoration.node(pos, pos + node.nodeSize, {
									"data-ghost": blockGhost(node, parent),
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
