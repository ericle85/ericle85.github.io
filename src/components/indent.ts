import type { Editor } from "@tiptap/core";

function isListType(name: string): boolean {
	return name === "bulletList" || name === "orderedList";
}

export function indentText(editor: Editor): boolean {
	return editor.commands.command(({ state, dispatch, tr }) => {
		const { $from } = state.selection;
		const depth = $from.depth;
		if (depth < 1 || $from.parent.type.name !== "paragraph") return false;
		const index = $from.index(depth - 1);
		if (index === 0) return false;
		const above = $from.node(depth - 1).child(index - 1);
		let aboveIndent = 0;
		if (above.type.name === "paragraph") aboveIndent = above.attrs.indent ?? 0;
		else if (!isListType(above.type.name)) return false;
		const indent = $from.parent.attrs.indent ?? 0;
		if (indent > aboveIndent) return false;
		const pos = $from.before(depth);
		tr.setNodeMarkup(pos, undefined, {
			...$from.parent.attrs,
			indent: indent + 1,
		});
		if (dispatch) dispatch(tr);
		return true;
	});
}

export function outdentText(editor: Editor): boolean {
	return editor.commands.command(({ state, dispatch, tr }) => {
		const { $from } = state.selection;
		if ($from.depth < 1 || $from.parent.type.name !== "paragraph") return false;
		const indent = $from.parent.attrs.indent ?? 0;
		if (indent <= 0) return false;
		const pos = $from.before($from.depth);
		tr.setNodeMarkup(pos, undefined, {
			...$from.parent.attrs,
			indent: indent - 1,
		});
		if (dispatch) dispatch(tr);
		return true;
	});
}
