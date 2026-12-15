import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { Divider } from "../components/blocks/divider";
import { Header } from "../components/blocks/header";
import { ListItem } from "../components/blocks/list";
import { Subpage } from "../components/blocks/subpage";
import { Text } from "../components/blocks/text";

const listNames = new Set(["bulletList", "orderedList"]);

type ListRun = {
	start: number;
	end: number;
	firstEnd: number;
	starts: number[];
	first: PMNode;
	nodes: PMNode[];
};

function listRuns(doc: PMNode): ListRun[] {
	const runs: ListRun[] = [];
	let run: ListRun | null = null;
	const close = () => {
		if (run && run.nodes.length > 1) runs.push(run);
		run = null;
	};
	doc.forEach((child, pos) => {
		if (listNames.has(child.type.name)) {
			if (run && run.first.type.name === child.type.name) {
				run.nodes.push(child);
				run.end = pos + child.nodeSize;
				run.starts.push(pos);
			} else {
				close();
				run = {
					start: pos,
					end: pos + child.nodeSize,
					firstEnd: pos + child.nodeSize,
					starts: [pos],
					first: child,
					nodes: [child],
				};
			}
		} else {
			close();
		}
	});
	close();
	return runs;
}

export const mergeAdjacentLists = Extension.create({
	name: "mergeAdjacentLists",
	addProseMirrorPlugins() {
		return [
			new Plugin({
				key: new PluginKey("mergeAdjacentLists"),
				appendTransaction(_transactions, oldState, newState) {
					if (newState.doc.nodeSize >= oldState.doc.nodeSize) return null;
					const runs = listRuns(newState.doc);
					if (!runs.length) return null;
					const tr = newState.tr;
					for (const run of [...runs].reverse()) {
						const items: PMNode[] = [];
						for (const node of run.nodes)
							node.forEach((item) => {
								items.push(item);
							});
						tr.replaceWith(
							run.start,
							run.end,
							run.first.type.create(run.first.attrs, items),
						);
					}
					const { selection } = newState;
					const mapPos = (pos: number) => {
						for (const run of runs) {
							if (pos < run.start || pos > run.end) continue;
							if (pos <= run.firstEnd) return pos;
							let offset = 0;
							for (const start of run.starts) if (start < pos) offset += 1;
							return pos - (2 * offset - 2);
						}
						return pos;
					};
					const inRun = (pos: number) =>
						runs.some((run) => pos >= run.start && pos <= run.end);
					if (inRun(selection.head) || inRun(selection.anchor)) {
						const head = mapPos(selection.head);
						const $head = tr.doc.resolve(head);
						const anchor = mapPos(selection.anchor);
						tr.setSelection(
							$head.parent.inlineContent && anchor <= head
								? TextSelection.between(tr.doc.resolve(anchor), $head)
								: TextSelection.near($head),
						);
					}
					return tr;
				},
			}),
		];
	},
});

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
	mergeAdjacentLists,
];
