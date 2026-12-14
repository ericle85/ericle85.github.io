import StarterKit from "@tiptap/starter-kit";
import { Divider } from "../components/blocks/divider";
import { Header } from "../components/blocks/header";
import { ListItem } from "../components/blocks/list";
import { Subpage } from "../components/blocks/subpage";
import { Text } from "../components/blocks/text";

export const baseExtensions = [
	StarterKit.configure({
		paragraph: false,
		heading: false,
		listItem: false,
		horizontalRule: false,
	}),
	Text,
	Header,
	ListItem,
	Divider,
	Subpage,
];
