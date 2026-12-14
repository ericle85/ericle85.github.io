import { Heading } from "@tiptap/extension-heading";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { BlockGhostText } from "./block";

export const headerGhostText: BlockGhostText = (node: PMNode) =>
	`Heading ${node.attrs.level}`;

export const Header = Heading.extend({});
