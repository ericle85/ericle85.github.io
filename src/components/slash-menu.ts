import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import Suggestion, {
	exitSuggestion,
	type SuggestionProps,
} from "@tiptap/suggestion";
import { addPage } from "../lib/store";

export type SlashItem = {
	id: string;
	title: string;
	action: (editor: Editor) => void;
};

let openMenus = 0;

export function isSlashMenuOpen(): boolean {
	return openMenus > 0;
}

export function filterSlashItems(
	items: SlashItem[],
	query: string,
): SlashItem[] {
	const needle = query.trim().toLowerCase();
	if (!needle) return items;
	return items.filter((item) => item.title.toLowerCase().includes(needle));
}

export function slashItems(currentSlug: string): SlashItem[] {
	return [
		{
			id: "text",
			title: "Text",
			action: (editor) => editor.chain().focus().setParagraph().run(),
		},
		{
			id: "heading1",
			title: "Heading 1",
			action: (editor) => editor.chain().focus().setHeading({ level: 1 }).run(),
		},
		{
			id: "heading2",
			title: "Heading 2",
			action: (editor) => editor.chain().focus().setHeading({ level: 2 }).run(),
		},
		{
			id: "heading3",
			title: "Heading 3",
			action: (editor) => editor.chain().focus().setHeading({ level: 3 }).run(),
		},
		{
			id: "bulletList",
			title: "Bullet List",
			action: (editor) => editor.chain().focus().toggleBulletList().run(),
		},
		{
			id: "numberedList",
			title: "Numbered List",
			action: (editor) => editor.chain().focus().toggleOrderedList().run(),
		},
		{
			id: "divider",
			title: "Divider",
			action: (editor) => editor.chain().focus().setHorizontalRule().run(),
		},
		{
			id: "subpage",
			title: "Page",
			action: (editor) => {
				const entry = addPage(currentSlug);
				editor
					.chain()
					.focus()
					.insertContent({ type: "subpage", attrs: { slug: entry.slug } })
					.run();

				let pos = -1;
				editor.state.doc.descendants((node, at) => {
					if (
						pos === -1 &&
						node.type.name === "subpage" &&
						node.attrs.slug === entry.slug
					) {
						pos = at;
					}
				});
				if (pos === -1) return;
				const after = pos + 1;
				if (!editor.state.doc.nodeAt(after)?.isTextblock) {
					editor.chain().insertContentAt(after, { type: "paragraph" }).run();
				}
				const $after = editor.state.doc.resolve(after);
				let liDepth = -1;
				for (let depth = $after.depth; depth > 0; depth -= 1) {
					if ($after.node(depth).type.name === "listItem") {
						liDepth = depth;
						break;
					}
				}
				const li = liDepth > 0 ? $after.node(liDepth) : null;
				if (
					li &&
					li.childCount === 2 &&
					li.firstChild?.type.name === "subpage" &&
					li.lastChild?.type.name === "paragraph" &&
					li.lastChild.content.size === 0
				) {
					const caretLine = li.lastChild.type;
					editor.commands.command(({ tr, dispatch }) => {
						const liPos = $after.before(liDepth);
						tr.delete(liPos + 2, liPos + 4);
						tr.insert(liPos + 2, li.type.create(null, [caretLine.create()]));
						if (dispatch) {
							tr.setSelection(TextSelection.near(tr.doc.resolve(liPos + 4)));
							dispatch(tr);
						}
						return true;
					});
					return;
				}
				editor.commands.setTextSelection(after + 1);
			},
		},
	];
}

export function registerSlashMenu(editor: Editor, currentSlug: string) {
	editor.registerPlugin(
		createSlashMenuExtension(editor, currentSlug),
		(plugin, plugins) => [plugin, ...plugins],
	);
}

export function createSlashMenuExtension(editor: Editor, currentSlug: string) {
	let popup: HTMLDivElement | null = null;
	let items: SlashItem[] = [];
	let activeIndex = 0;
	let currentProps: SuggestionProps<SlashItem> | null = null;
	let unmount: (() => void) | null = null;

	const renderList = () => {
		if (!popup || !currentProps) return;
		popup.innerHTML = "";
		items.forEach((item, index) => {
			const button = document.createElement("button");
			button.type = "button";
			button.className =
				index === activeIndex ? "slash-item active" : "slash-item";
			button.textContent = item.title;
			button.addEventListener("click", () => currentProps?.command(item));
			popup?.appendChild(button);
		});
		const hint = document.createElement("div");
		hint.className = "slash-hint";
		hint.textContent = "↑↓ navigate · Enter select · Esc close";
		popup.appendChild(hint);
	};

	return Suggestion({
		editor,
		char: "/",
		items: ({ query }) => filterSlashItems(slashItems(currentSlug), query),
		command: ({ editor: target, range, props }) => {
			target.chain().focus().deleteRange(range).run();
			props.action(target);
		},
		render: () => ({
			onStart: (props) => {
				openMenus += 1;
				currentProps = props;
				items = props.items;
				activeIndex = 0;
				popup = document.createElement("div");
				popup.className = "slash-menu";
				popup.addEventListener("mousedown", (event) => event.preventDefault());
				unmount = props.mount(popup);
				renderList();
			},
			onUpdate: (props) => {
				currentProps = props;
				items = props.items;
				if (activeIndex >= items.length) {
					activeIndex = Math.max(0, items.length - 1);
				}
				renderList();
			},
			onKeyDown: (props) => {
				if (!popup) return false;
				if (props.event.key === "ArrowUp") {
					if (items.length > 0) {
						activeIndex = (activeIndex - 1 + items.length) % items.length;
					}
					renderList();
					return true;
				}
				if (props.event.key === "ArrowDown") {
					if (items.length > 0) {
						activeIndex = (activeIndex + 1) % items.length;
					}
					renderList();
					return true;
				}
				if (props.event.key === "Enter") {
					const item = items[activeIndex];
					if (!item || !currentProps) return false;
					currentProps.command(item);
					return true;
				}
				if (props.event.key === "Escape") {
					exitSuggestion(props.view);
					return true;
				}
				return false;
			},
			onExit: () => {
				openMenus = Math.max(0, openMenus - 1);
				unmount?.();
				popup?.remove();
				popup = null;
				currentProps = null;
				unmount = null;
			},
		}),
	});
}
