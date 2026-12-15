import { Heading } from "@tiptap/extension-heading";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { BlockGhostText } from "./block";

const headerGhostText: BlockGhostText = (node: PMNode) => `Heading ${node.attrs.level}`;

const Header = Heading.extend({});

export { Header, headerGhostText };
