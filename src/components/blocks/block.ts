import { Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

type BlockGhostText = string | ((node: PMNode, parent: PMNode | null) => string);

declare module "@tiptap/core" {
    interface NodeConfig<Options, Storage> {
        ghostText?: BlockGhostText;
    }
}

const Block = Node.create({
    group: "block",

    extendNodeSchema(extension) {
        return { ghostText: this.options.ghostText ?? extension.config.ghostText };
    },
});

export { Block };
export type { BlockGhostText };
