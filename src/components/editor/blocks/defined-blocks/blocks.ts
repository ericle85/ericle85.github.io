import { Heading } from "@tiptap/extension-heading";
import { HorizontalRule } from "@tiptap/extension-horizontal-rule";
import { ListItem as TiptapListItem } from "@tiptap/extension-list";
import { Paragraph } from "@tiptap/extension-paragraph";
import {
    headingGhostText,
    indentAttribute,
    linkAttributes,
    pageTitleFor,
    paragraphGhostText,
    slugFromElement,
    subpageSlugAttribute,
    textKeyboardShortcuts,
} from "./block-behaviors";
import { Block, defineBlock } from "../block-kit";
import { emptyListPlugin } from "./list/empty-prune";
import { listKeyboardShortcuts } from "./list/shortcuts";

const Text = defineBlock({
    base: Paragraph,
    kind: "text",
    ghostText: paragraphGhostText,
    attributes() {
        return { ...this.parent?.(), indent: indentAttribute };
    },
    shortcuts() {
        return textKeyboardShortcuts(this.editor);
    },
});

const Header = defineBlock({
    base: Heading,
    kind: "heading",
    keepGhostTextVisible: true,
    ghostText: headingGhostText,
});

const ListItem = defineBlock({
    base: TiptapListItem,
    kind: "list-item",
    ghostText: "List",
    content: "paragraph? block*",
    shortcuts() {
        return listKeyboardShortcuts(this.editor);
    },
    plugins() {
        return [emptyListPlugin()];
    },
});

const Divider = defineBlock({
    base: HorizontalRule,
    kind: "divider",
    atom: true,
});

const Subpage = defineBlock({
    base: Block,
    name: "subpage",
    kind: "page",
    atom: true,
    attributes() {
        return { slug: subpageSlugAttribute };
    },
    parseHTML() {
        return [{ tag: "a[data-subpage]", priority: 51, getAttrs: slugFromElement }];
    },
    renderHTML({ node, HTMLAttributes }) {
        return ["a", linkAttributes(node, HTMLAttributes), pageTitleFor(node)];
    },
    renderText({ node }) {
        return pageTitleFor(node);
    },
});

const blockExtensions = [Text, Header, ListItem, Divider, Subpage];

export { blockExtensions, Divider, Header, ListItem, Subpage, Text };
export { Block, blockPropertiesOf } from "../block-kit";
export type { BlockGhostText, BlockProperties } from "../block-kit";
