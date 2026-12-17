import { StarterKit } from "@tiptap/starter-kit";
import { blockExtensions } from "../components/editor/blocks/defined-blocks/blocks";
import { mergeAdjacentLists } from "../components/editor/blocks/defined-blocks/list/merge";
import { BlockSelection } from "../components/editor/selection/block-selection-plugin";

const starterKit = StarterKit.configure({
    paragraph: false,
    heading: false,
    listItem: false,
    horizontalRule: false,
    trailingNode: { notAfter: ["heading"] },
    gapcursor: false,
});

const baseExtensions = [starterKit, ...blockExtensions, mergeAdjacentLists, BlockSelection];

export { baseExtensions };
export { mergeAdjacentLists } from "../components/editor/blocks/defined-blocks/list/merge";
