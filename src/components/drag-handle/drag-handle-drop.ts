import type { Node as PMNode } from "@tiptap/pm/model";
import { isListType, posOfIndex } from "./drag-handle-moves";

interface Unit {
    el: HTMLElement;
    pos: number;
    size: number;
    docIndex: number;
    listType: string | null;
}

interface UnitDescriptor {
    pos: number;
    size: number;
    docIndex: number;
    listType: string | null;
}

interface DescriptorArgs {
    item: PMNode;
    pos: number;
    index: number;
    listType: string;
}

type Drop =
    | { type: "block"; to: number }
    | { type: "item"; targetPos: number; after: boolean }
    | { type: "newList"; targetIndex: number }
    | { type: "splitList"; listDocIndex: number; splitPos: number }
    | null;

interface Candidate {
    u: Unit;
    after: boolean;
}

interface ListDropContext {
    us: Unit[];
    from: Unit;
    next: Unit | null;
    prev: Unit | null;
}

function isAdjacentToDragged(candidate: Candidate, from: Unit): boolean {
    const { u, after } = candidate;
    if (u.pos === from.pos) {
        return true;
    }
    if (!after && u.pos === from.pos + from.size) {
        return true;
    }
    return after && u.pos + u.size === from.pos;
}

function listCandidates(next: Unit | null, prev: Unit | null, listType: string): Candidate[] {
    const candidates: Candidate[] = [];
    if (next && next.listType === listType) {
        candidates.push({ u: next, after: false });
    }
    if (prev && prev.listType === listType) {
        candidates.push({ u: prev, after: true });
    }
    return candidates;
}

function newListTargetIndex(us: Unit[], next: Unit | null): number {
    if (next) {
        return next.docIndex;
    }
    const last = us.at(-1) ?? null;
    if (!last) {
        return 0;
    }
    return last.docIndex + 1;
}

function resolveListDrop(ctx: ListDropContext): Drop {
    const { us, from, next, prev } = ctx;
    const candidates = listCandidates(next, prev, from.listType ?? "");
    const target = candidates.find((candidate) => !isAdjacentToDragged(candidate, from));
    if (target) {
        return { type: "item", targetPos: target.u.pos, after: target.after };
    }
    if (candidates.length > 0) {
        return null;
    }
    return { type: "newList", targetIndex: newListTargetIndex(us, next) };
}

function blockDropTo(from: Unit, to: number): Drop {
    if (to === from.docIndex || to === from.docIndex + 1) {
        return null;
    }
    return { type: "block", to };
}

function splitDropFor(next: Unit, prev: Unit | null): Drop {
    if (prev === null || prev.docIndex !== next.docIndex) {
        return null;
    }
    return { type: "splitList", listDocIndex: next.docIndex, splitPos: next.pos };
}

function endDropTo(from: Unit, prev: Unit | null): Drop {
    if (!prev) {
        return null;
    }
    return blockDropTo(from, prev.docIndex + 1);
}

function resolveBlockDrop(from: Unit, next: Unit | null, prev: Unit | null): Drop {
    if (!next) {
        return endDropTo(from, prev);
    }
    if (next.listType && prev?.listType === next.listType) {
        return splitDropFor(next, prev);
    }
    return blockDropTo(from, next.docIndex);
}

function resolveDrop(us: Unit[], dragFrom: number, slot: number): Drop {
    const from = us[dragFrom] ?? null;
    if (!from) {
        return null;
    }
    let next: Unit | null = null;
    if (slot < us.length) {
        next = us[slot] ?? null;
    }
    let prev: Unit | null = null;
    if (slot > 0) {
        prev = us[slot - 1] ?? null;
    }
    if (from.listType) {
        return resolveListDrop({ us, from, next, prev });
    }
    return resolveBlockDrop(from, next, prev);
}

function listItemsOf(el: HTMLElement): HTMLElement[] {
    return [...el.children].filter((child) => child.tagName === "LI") as HTMLElement[];
}

function listOrSelf(el: Element): HTMLElement[] {
    if (el.tagName === "UL" || el.tagName === "OL") {
        return listItemsOf(el as HTMLElement);
    }
    return [el as HTMLElement];
}

function collectElements(root: HTMLElement): HTMLElement[] {
    return [...root.children].flatMap(listOrSelf);
}

function descriptorFor(args: DescriptorArgs): UnitDescriptor {
    return { pos: args.pos, size: args.item.nodeSize, docIndex: args.index, listType: args.listType };
}

function descriptorsOf(child: PMNode, pos: number, index: number): UnitDescriptor[] {
    if (!isListType(child.type.name)) {
        return [{ pos, size: child.nodeSize, docIndex: index, listType: null }];
    }
    let itemPos = pos + 1;
    return child.children.map((item) => {
        const current = itemPos;
        itemPos += item.nodeSize;
        return descriptorFor({ item, pos: current, index, listType: child.type.name });
    });
}

function unitDescriptors(doc: PMNode): UnitDescriptor[] {
    return doc.children.flatMap((child, index) => descriptorsOf(child, posOfIndex(doc, index), index));
}

function pairUnit(descriptor: UnitDescriptor, el: HTMLElement | null): Unit[] {
    if (!el) {
        return [];
    }
    return [{ el, ...descriptor }];
}

function pairUnits(descriptors: UnitDescriptor[], els: HTMLElement[]): Unit[] {
    return descriptors.flatMap((descriptor, i) => pairUnit(descriptor, els[i] ?? null));
}

export { collectElements, pairUnits, resolveDrop, type Drop, type Unit, type UnitDescriptor, unitDescriptors };
