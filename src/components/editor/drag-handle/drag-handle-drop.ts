import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { isListType } from "../blocks/defined-blocks/list/types";

interface DraggableBlock extends BlockDescriptor {
    el: HTMLElement;
}

interface BlockDescriptor {
    pos: number;
    size: number;
    docIndex: number;
    listType: string | null;
}

type Drop =
    | { type: "block"; to: number }
    | { type: "item"; targetPos: number; after: boolean }
    | { type: "newList"; targetIndex: number }
    | { type: "splitList"; listDocIndex: number; splitPos: number }
    | null;

interface ListDropCandidate {
    block: DraggableBlock;
    after: boolean;
}

interface ListDropContext {
    blocks: DraggableBlock[];
    dragged: DraggableBlock;
    next: DraggableBlock | null;
    previous: DraggableBlock | null;
}

function isAdjacentToDragged(candidate: ListDropCandidate, dragged: DraggableBlock): boolean {
    const { block, after } = candidate;
    if (block.pos === dragged.pos) {
        return true;
    }
    if (!after && block.pos === dragged.pos + dragged.size) {
        return true;
    }
    return after && block.pos + block.size === dragged.pos;
}

function listDropCandidates(
    next: DraggableBlock | null,
    previous: DraggableBlock | null,
    listType: string,
): ListDropCandidate[] {
    const candidates: ListDropCandidate[] = [];
    if (next && next.listType === listType) {
        candidates.push({ block: next, after: false });
    }
    if (previous && previous.listType === listType) {
        candidates.push({ block: previous, after: true });
    }
    return candidates;
}

function newListTargetIndex(blocks: DraggableBlock[], next: DraggableBlock | null): number {
    if (next) {
        return next.docIndex;
    }
    const last = blocks.at(-1) ?? null;
    if (!last) {
        return 0;
    }
    return last.docIndex + 1;
}

function resolveListDrop(context: ListDropContext): Drop {
    const { blocks, dragged, next, previous } = context;
    const candidates = listDropCandidates(next, previous, dragged.listType ?? "");
    const target = candidates.find((candidate) => !isAdjacentToDragged(candidate, dragged));
    if (target) {
        return { type: "item", targetPos: target.block.pos, after: target.after };
    }
    if (candidates.length > 0) {
        return null;
    }
    return { type: "newList", targetIndex: newListTargetIndex(blocks, next) };
}

function blockDropTo(dragged: DraggableBlock, to: number): Drop {
    if (to === dragged.docIndex || to === dragged.docIndex + 1) {
        return null;
    }
    return { type: "block", to };
}

function splitDropFor(next: DraggableBlock, previous: DraggableBlock | null): Drop {
    if (previous === null || previous.docIndex !== next.docIndex) {
        return null;
    }
    return { type: "splitList", listDocIndex: next.docIndex, splitPos: next.pos };
}

function endDropTo(dragged: DraggableBlock, previous: DraggableBlock | null): Drop {
    if (!previous) {
        return null;
    }
    return blockDropTo(dragged, previous.docIndex + 1);
}

function resolveNonListDrop(
    dragged: DraggableBlock,
    next: DraggableBlock | null,
    previous: DraggableBlock | null,
): Drop {
    if (!next) {
        return endDropTo(dragged, previous);
    }
    if (next.listType && previous?.listType === next.listType) {
        return splitDropFor(next, previous);
    }
    return blockDropTo(dragged, next.docIndex);
}

function neighbouringBlocks(
    blocks: DraggableBlock[],
    slot: number,
): { next: DraggableBlock | null; previous: DraggableBlock | null } {
    const next = blocks[slot] ?? null;
    const previous = blocks[slot - 1] ?? null;
    return { next, previous };
}

function resolveDrop(blocks: DraggableBlock[], draggedIndex: number, slot: number): Drop {
    const dragged = blocks[draggedIndex] ?? null;
    if (!dragged) {
        return null;
    }
    const { next, previous } = neighbouringBlocks(blocks, slot);
    if (dragged.listType) {
        return resolveListDrop({ blocks, dragged, next, previous });
    }
    return resolveNonListDrop(dragged, next, previous);
}

function descriptorsOf(child: PMNode, pos: number, index: number): BlockDescriptor[] {
    if (!isListType(child.type.name)) {
        return [{ pos, size: child.nodeSize, docIndex: index, listType: null }];
    }
    let itemPos = pos + 1;
    return child.children.map((item) => {
        const descriptor = { pos: itemPos, size: item.nodeSize, docIndex: index, listType: child.type.name };
        itemPos += item.nodeSize;
        return descriptor;
    });
}

function blockDescriptors(doc: PMNode): BlockDescriptor[] {
    let pos = 0;
    return doc.children.flatMap((child, index) => {
        const descriptors = descriptorsOf(child, pos, index);
        pos += child.nodeSize;
        return descriptors;
    });
}

function draggableBlock(editor: Editor, descriptor: BlockDescriptor): DraggableBlock[] {
    const el = editor.view.nodeDOM(descriptor.pos);
    if (el instanceof HTMLElement) {
        return [{ el, ...descriptor }];
    }
    return [];
}

function topLevelBlocks(editor: Editor): DraggableBlock[] {
    return blockDescriptors(editor.state.doc).flatMap((descriptor) => draggableBlock(editor, descriptor));
}

export { blockDescriptors, resolveDrop, topLevelBlocks, type BlockDescriptor, type DraggableBlock, type Drop };
