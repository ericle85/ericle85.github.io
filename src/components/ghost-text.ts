import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { BlockGhostText } from "./blocks/block";
import { headerGhostText } from "./blocks/header";
import { listGhostText } from "./blocks/list";
import { textGhostText } from "./blocks/text";

const blockGhostTexts: Record<string, BlockGhostText> = {
	paragraph: textGhostText,
	heading: headerGhostText,
	listItem: listGhostText,
};

function blockGhost(node: PMNode, parent: PMNode | null): string | null {
	const specGhost = (node.type.spec as { ghostText?: BlockGhostText })
		.ghostText;
	const ghostText =
		specGhost ??
		(parent && blockGhostTexts[parent.type.name]) ??
		blockGhostTexts[node.type.name];
	if (typeof ghostText === "function") return ghostText(node, parent);
	return ghostText ?? null;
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
							const ghost = blockGhost(node, parent);
							if (ghost === null) return;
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
