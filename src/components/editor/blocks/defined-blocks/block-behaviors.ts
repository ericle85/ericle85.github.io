import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { getTitle, pageHref } from "../../../../lib/store";
import { blockPropertiesOf } from "../block-kit";
import { isEmptyParagraph, outdentBlock, whenApplicable } from "../block-operations";

function paragraphGhostText(_node: PMNode, parent: PMNode | null): string {
    if (parent && blockPropertiesOf(parent)?.kind === "list-item") {
        return "List";
    }
    return "Press / to insert blocks";
}

function indentStyle({ indent }: { indent: number }): Record<string, string> {
    if (indent <= 0) {
        return {};
    }
    return { style: `margin-left: ${indent * 1.4}em` };
}

const indentAttribute = {
    default: 0,
    renderHTML: indentStyle,
};

function isEmptyIndentedParagraph(editor: Editor): boolean {
    if (!isEmptyParagraph(editor)) {
        return false;
    }
    return (editor.state.selection.$from.parent.attrs.indent ?? 0) > 0;
}

const backspaceEmptyIndentedParagraph = whenApplicable(isEmptyIndentedParagraph, outdentBlock);

function textKeyboardShortcuts(editor: Editor): Record<string, () => boolean> {
    return {
        Backspace: () => backspaceEmptyIndentedParagraph(editor),
    };
}

function headingGhostText(node: PMNode): string {
    return `Heading ${node.attrs.level}`;
}

const subpageSlugAttribute = { default: null };
const subpageSlugPattern = /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/u;

function slugFromElement(element: Element): { slug: string } | false {
    const { subpage: slug } = (element as HTMLElement).dataset;
    if (!slug || !subpageSlugPattern.test(slug)) {
        return false;
    }
    return { slug };
}

function linkAttributes(node: PMNode, htmlAttributes: Record<string, unknown>): Record<string, unknown> {
    return {
        ...htmlAttributes,
        href: pageHref(node.attrs.slug),
        "data-subpage": node.attrs.slug,
    };
}

function pageTitleFor(node: PMNode): string {
    return getTitle(node.attrs.slug);
}

export {
    headingGhostText,
    indentAttribute,
    linkAttributes,
    pageTitleFor,
    paragraphGhostText,
    slugFromElement,
    subpageSlugAttribute,
    textKeyboardShortcuts,
};
