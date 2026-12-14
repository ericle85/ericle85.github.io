import { ListItem as TiptapListItem } from "@tiptap/extension-list";

export const listGhostText = "List";

export const ListItem = TiptapListItem.extend({
	content: "paragraph? block*",
});
