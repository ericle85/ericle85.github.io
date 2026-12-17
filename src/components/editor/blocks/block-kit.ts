import { Node, type NodeConfig } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

type BlockGhostText = string | ((node: PMNode, parent: PMNode | null) => string);

type BlockKind = "text" | "heading" | "list-item" | "divider" | "page";

interface BlockProperties {
    kind: BlockKind;
    movable: boolean;
    selectable: boolean;
    deletable: boolean;
    atom: boolean;
    keepGhostTextVisible: boolean;
    ghostText?: BlockGhostText;
}

interface BlockSpec {
    base: Node;
    kind: BlockKind;
    name?: string;
    movable?: boolean;
    selectable?: boolean;
    deletable?: boolean;
    atom?: boolean;
    keepGhostTextVisible?: boolean;
    ghostText?: BlockGhostText;
    content?: NodeConfig["content"];
    attributes?: NodeConfig["addAttributes"];
    shortcuts?: NodeConfig["addKeyboardShortcuts"];
    plugins?: NodeConfig["addProseMirrorPlugins"];
    parseHTML?: NodeConfig["parseHTML"];
    renderHTML?: NodeConfig["renderHTML"];
    renderText?: NodeConfig["renderText"];
}

declare module "@tiptap/core" {
    interface NodeConfig<Options, Storage> {
        ghostText?: BlockGhostText;
        block?: BlockProperties;
    }
}

function blockSchema(
    extension: { config: { ghostText?: BlockGhostText; block?: BlockProperties } },
    optionsGhostText?: BlockGhostText,
): Record<string, unknown> {
    const ghostText = optionsGhostText ?? extension.config.ghostText;
    const properties = extension.config.block;
    const schema: Record<string, unknown> = {};
    if (properties) {
        schema.block = properties;
    }
    if (typeof ghostText === "string" || typeof ghostText === "function") {
        schema.ghostText = ghostText;
    }
    return schema;
}

const Block = Node.create({
    group: "block",
    extendNodeSchema(extension) {
        return blockSchema(extension, this.options.ghostText);
    },
});

function blockPropertiesFrom(spec: BlockSpec): BlockProperties {
    return {
        kind: spec.kind,
        movable: spec.movable ?? true,
        selectable: spec.selectable ?? true,
        deletable: spec.deletable ?? true,
        atom: spec.atom ?? false,
        keepGhostTextVisible: spec.keepGhostTextVisible ?? false,
        ghostText: spec.ghostText,
    };
}

function blockConfigFor(spec: BlockSpec, properties: BlockProperties): Partial<NodeConfig> {
    const config: Partial<NodeConfig> = {
        atom: properties.atom,
        block: properties,
    };
    if (spec.name) {
        config.name = spec.name;
    }
    if (typeof properties.ghostText === "string" || typeof properties.ghostText === "function") {
        config.ghostText = properties.ghostText;
    }
    if (spec.content) {
        config.content = spec.content;
    }
    if (spec.attributes) {
        config.addAttributes = spec.attributes;
    }
    if (spec.shortcuts) {
        config.addKeyboardShortcuts = spec.shortcuts;
    }
    if (spec.plugins) {
        config.addProseMirrorPlugins = spec.plugins;
    }
    if (spec.parseHTML) {
        config.parseHTML = spec.parseHTML;
    }
    if (spec.renderHTML) {
        config.renderHTML = spec.renderHTML;
    }
    if (spec.renderText) {
        config.renderText = spec.renderText;
    }
    return config;
}

function defineBlock(spec: BlockSpec): Node {
    const properties = blockPropertiesFrom(spec);
    return spec.base.extend(blockConfigFor(spec, properties));
}

function blockPropertiesOf(node: PMNode): BlockProperties | null {
    const { block } = node.type.spec as { block?: BlockProperties };
    return block ?? null;
}

export { Block, blockPropertiesOf, defineBlock };
export type { BlockGhostText, BlockKind, BlockProperties, BlockSpec };
