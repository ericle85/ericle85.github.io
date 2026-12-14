import { Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

export type BlockGhostText =
	string | ((node: PMNode, parent: PMNode | null) => string);

declare module "@tiptap/core" {
	interface NodeConfig<Options, Storage> {
		ghostText?: BlockGhostText;
	}
}

export const Block = Node.create({
	group: "block",

	extendNodeSchema(extension) {
		const optionGhost = this.options.ghostText;
		if (optionGhost !== undefined) return { ghostText: optionGhost };
		const configGhost = extension.config.ghostText;
		if (configGhost !== undefined) return { ghostText: configGhost };
		return {};
	},
});
