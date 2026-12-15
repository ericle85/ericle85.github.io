import type { Node as PMNode } from "@tiptap/pm/model";
import { getTitle } from "../../lib/store";
import { Block } from "./block";

const slugAttribute = { default: null };

function subpageAttrs(element: Element): Record<string, unknown> {
    return { slug: (element as HTMLElement).dataset.subpage };
}

function subpageHtmlAttrs(node: PMNode, HTMLAttributes: Record<string, unknown>): Record<string, unknown> {
    return {
        ...HTMLAttributes,
        href: `/${node.attrs.slug}`,
        "data-subpage": node.attrs.slug,
    };
}

const Subpage = Block.extend({
    name: "subpage",
    atom: true,

    addAttributes() {
        return { slug: slugAttribute };
    },

    parseHTML() {
        return [{ tag: "a[data-subpage]", getAttrs: subpageAttrs }];
    },

    renderHTML({ node, HTMLAttributes }) {
        return ["a", subpageHtmlAttrs(node, HTMLAttributes), getTitle(node.attrs.slug)];
    },

    renderText({ node }) {
        return getTitle(node.attrs.slug);
    },
});

export { Subpage };
