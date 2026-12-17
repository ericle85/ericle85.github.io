import type { Node as PMNode } from "@tiptap/pm/model";
import { getTitle, pageHref } from "../../lib/store";
import { Block } from "./block";

const slugAttribute = { default: null };

function subpageAttrs(element: Element): { slug: string } | false {
    const { subpage: slug } = (element as HTMLElement).dataset;
    if (!slug || !/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/u.test(slug)) {
        return false;
    }
    return { slug };
}

function subpageHtmlAttrs(node: PMNode, HTMLAttributes: Record<string, unknown>): Record<string, unknown> {
    return {
        ...HTMLAttributes,
        href: pageHref(node.attrs.slug),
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
        return [{ tag: "a[data-subpage]", priority: 51, getAttrs: subpageAttrs }];
    },

    renderHTML({ node, HTMLAttributes }) {
        return ["a", subpageHtmlAttrs(node, HTMLAttributes), getTitle(node.attrs.slug)];
    },

    renderText({ node }) {
        return getTitle(node.attrs.slug);
    },
});

export { Subpage };
