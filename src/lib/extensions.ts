import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { type EditorState, type Selection, type Transaction, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { Divider } from "../components/blocks/divider";
import { Header } from "../components/blocks/header";
import { ListItem } from "../components/blocks/list";
import { Subpage } from "../components/blocks/subpage";
import { Text } from "../components/blocks/text";
import { BlockSelection } from "../components/editor/block-selection";

const listNames = new Set(["bulletList", "orderedList"]);

interface Segment {
    child: PMNode;
    pos: number;
}

interface ListRun {
    start: number;
    end: number;
    firstEnd: number;
    starts: number[];
    first: PMNode;
    nodes: PMNode[];
}

function isList(node: PMNode): boolean {
    return listNames.has(node.type.name);
}

function childSegments(doc: PMNode): Segment[] {
    const segments: Segment[] = [];
    let pos = 0;
    for (let i = 0; i < doc.childCount; i += 1) {
        const child = doc.child(i);
        segments.push({ child, pos });
        pos += child.nodeSize;
    }
    return segments;
}

function canExtend(group: Segment[], segment: Segment): boolean {
    if (group.length === 0 || !isList(segment.child)) {
        return false;
    }
    const first = group[0]!.child;
    return isList(first) && first.type.name === segment.child.type.name;
}

function appendToGroup(groups: Segment[][], segment: Segment): void {
    const last = groups.at(-1) ?? [];
    if (canExtend(last, segment)) {
        last.push(segment);
        return;
    }
    groups.push([segment]);
}

function isMergeable(group: Segment[]): boolean {
    if (group.length < 2) {
        return false;
    }
    return isList(group[0]!.child);
}

function toRun(group: Segment[]): ListRun {
    const [first] = group;
    const last = group.at(-1)!;
    return {
        start: first!.pos,
        end: last.pos + last.child.nodeSize,
        firstEnd: first!.pos + first!.child.nodeSize,
        starts: group.map((segment) => segment.pos),
        first: first!.child,
        nodes: group.map((segment) => segment.child),
    };
}

function listRuns(doc: PMNode): ListRun[] {
    const groups: Segment[][] = [];
    for (const segment of childSegments(doc)) {
        appendToGroup(groups, segment);
    }
    return groups.filter(isMergeable).map(toRun);
}

function itemsOf(node: PMNode): PMNode[] {
    const items: PMNode[] = [];
    for (let i = 0; i < node.childCount; i += 1) {
        items.push(node.child(i));
    }
    return items;
}

function mergeRun(tr: Transaction, run: ListRun): void {
    const items = run.nodes.flatMap(itemsOf);
    tr.replaceWith(run.start, run.end, run.first.type.create(run.first.attrs, items));
}

function mergeRuns(tr: Transaction, runs: ListRun[]): void {
    for (let i = runs.length - 1; i >= 0; i -= 1) {
        mergeRun(tr, runs[i]!);
    }
}

function inRun(pos: number, runs: ListRun[]): boolean {
    return runs.some((run) => pos >= run.start && pos <= run.end);
}

function mapPosInRun(pos: number, run: ListRun): number {
    if (pos <= run.firstEnd) {
        return pos;
    }
    const offset = run.starts.filter((start) => start < pos).length;
    return pos - (2 * offset - 2);
}

function mapPos(pos: number, runs: ListRun[]): number {
    const run = runs.find((candidate) => pos >= candidate.start && pos <= candidate.end) ?? null;
    if (run === null) {
        return pos;
    }
    return mapPosInRun(pos, run);
}

function remapSelection(tr: Transaction, selection: Selection, runs: ListRun[]): void {
    if (!inRun(selection.head, runs) && !inRun(selection.anchor, runs)) {
        return;
    }
    const head = mapPos(selection.head, runs);
    const anchor = mapPos(selection.anchor, runs);
    const $head = tr.doc.resolve(head);
    if ($head.parent.inlineContent && anchor <= head) {
        tr.setSelection(TextSelection.between(tr.doc.resolve(anchor), $head));
        return;
    }
    tr.setSelection(TextSelection.near($head));
}

function appendMergeTransaction(
    _transactions: readonly Transaction[],
    oldState: EditorState,
    newState: EditorState,
): Transaction | null {
    if (newState.doc.nodeSize >= oldState.doc.nodeSize) {
        return null;
    }
    const runs = listRuns(newState.doc);
    if (runs.length === 0) {
        return null;
    }
    const { tr } = newState;
    mergeRuns(tr, runs);
    remapSelection(tr, newState.selection, runs);
    return tr;
}

function mergePlugins(): Plugin[] {
    const plugin = new Plugin({
        key: new PluginKey("mergeAdjacentLists"),
        appendTransaction: appendMergeTransaction,
    });
    return [plugin];
}

const mergeAdjacentLists = Extension.create({
    name: "mergeAdjacentLists",
    addProseMirrorPlugins: mergePlugins,
});

const baseExtensions = [
    StarterKit.configure({
        paragraph: false,
        heading: false,
        listItem: false,
        horizontalRule: false,
        trailingNode: { notAfter: ["heading"] },
    }),
    Text,
    Header,
    ListItem,
    Divider,
    Subpage,
    mergeAdjacentLists,
    BlockSelection,
];

export { mergeAdjacentLists, baseExtensions };
