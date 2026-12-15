import type { Editor } from "@tiptap/core";
import { Fragment, type NodeType, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";

export function moveBlock(editor: Editor, from: number, to: number): boolean {
	const { doc } = editor.state;
	if (from < 0 || from >= doc.childCount) return false;
	if (to < 0 || to > doc.childCount) return false;
	if (to === from || to === from + 1) return false;
	let pos = 0;
	for (let i = 0; i < from; i += 1) pos += doc.child(i).nodeSize;
	const size = doc.child(from).nodeSize;
	let insertAt = 0;
	for (let i = 0; i < to; i += 1) insertAt += doc.child(i).nodeSize;
	if (to > from) insertAt -= size;
	const node = doc.child(from);
	editor.commands.command(({ tr, dispatch }) => {
		tr.setMeta("skipTrailingNode", true);
		tr.delete(pos, pos + size);
		tr.insert(insertAt, node);
		tr.setSelection(
			TextSelection.near(
				tr.doc.resolve(Math.min(insertAt + 1, tr.doc.content.size)),
			),
		);
		if (dispatch) dispatch(tr);
		return true;
	});
	return true;
}

export function moveBlockMergingLists(
	editor: Editor,
	from: number,
	to: number,
): boolean {
	const { doc } = editor.state;
	if (from < 0 || from >= doc.childCount) return false;
	if (to < 0 || to > doc.childCount) return false;
	if (to === from || to === from + 1) return false;
	const left = from > 0 ? doc.child(from - 1) : null;
	const right = from + 1 < doc.childCount ? doc.child(from + 1) : null;
	const merges =
		!!left &&
		!!right &&
		isListType(left.type.name) &&
		left.type.name === right.type.name;
	let pos = 0;
	for (let i = 0; i < from; i += 1) pos += doc.child(i).nodeSize;
	const size = doc.child(from).nodeSize;
	let insertAt = 0;
	for (let i = 0; i < to; i += 1) insertAt += doc.child(i).nodeSize;
	if (to > from) insertAt -= size;
	const node = doc.child(from);
	const items: PMNode[] = [];
	let leftPos = 0;
	let merged = null;
	if (merges && left && right) {
		for (let i = 0; i < from - 1; i += 1) leftPos += doc.child(i).nodeSize;
		left.forEach((item) => {
			items.push(item);
		});
		right.forEach((item) => {
			items.push(item);
		});
		merged = left.type.create(left.attrs, items);
	}
	const insertPos = merged && insertAt > leftPos ? insertAt - 2 : insertAt;
	editor.commands.command(({ tr, dispatch }) => {
		tr.setMeta("skipTrailingNode", true);
		if (merged && left && right) {
			tr.replaceWith(
				leftPos,
				leftPos + left.nodeSize + size + right.nodeSize,
				Fragment.fromArray([merged]),
			);
			tr.insert(insertPos, node);
		} else {
			tr.delete(pos, pos + size);
			tr.insert(insertAt, node);
		}
		tr.setSelection(
			TextSelection.near(
				tr.doc.resolve(Math.min(insertPos + 1, tr.doc.content.size)),
			),
		);
		if (dispatch) dispatch(tr);
		return true;
	});
	return true;
}

export function moveListItem(
	editor: Editor,
	fromPos: number,
	targetPos: number,
	after: boolean,
): boolean {
	const { doc } = editor.state;
	const node = doc.nodeAt(fromPos);
	const target = doc.nodeAt(targetPos);
	if (node?.type.name !== "listItem" || target?.type.name !== "listItem")
		return false;
	const size = node.nodeSize;
	let listPos = -1;
	let listEmpties = false;
	doc.forEach((top, pos) => {
		if (
			listPos < 0 &&
			pos < fromPos &&
			fromPos < pos + top.nodeSize &&
			(top.type.name === "bulletList" || top.type.name === "orderedList")
		) {
			listPos = pos;
			listEmpties = top.childCount === 1;
		}
	});
	if (listPos < 0) return false;
	let insertAt = after ? targetPos + target.nodeSize : targetPos;
	if (insertAt > fromPos) insertAt -= size;
	if (listEmpties && insertAt > listPos) insertAt -= 2;
	editor.commands.command(({ tr, dispatch }) => {
		tr.setMeta("skipTrailingNode", true);
		tr.delete(fromPos, fromPos + size);
		if (listEmpties) tr.delete(listPos, listPos + 2);
		tr.insert(insertAt, node);
		tr.setSelection(
			TextSelection.near(
				tr.doc.resolve(Math.min(insertAt + 1, tr.doc.content.size)),
			),
		);
		if (dispatch) dispatch(tr);
		return true;
	});
	return true;
}

export function moveListItemToNewList(
	editor: Editor,
	fromPos: number,
	targetIndex: number,
): boolean {
	const { doc } = editor.state;
	const node = doc.nodeAt(fromPos);
	if (node?.type.name !== "listItem") return false;
	const size = node.nodeSize;
	let listPos = -1;
	let listEmpties = false;
	let listType: NodeType | null = null;
	let scan = 0;
	for (const top of doc.children) {
		if (
			scan < fromPos &&
			fromPos < scan + top.nodeSize &&
			isListType(top.type.name)
		) {
			listPos = scan;
			listEmpties = top.childCount === 1;
			listType = top.type;
			break;
		}
		scan += top.nodeSize;
	}
	if (listPos < 0 || !listType) return false;
	let targetPos = 0;
	const idx = Math.min(targetIndex, doc.childCount);
	for (let j = 0; j < idx; j += 1) targetPos += doc.child(j).nodeSize;
	let insertAt = targetPos;
	if (targetPos > fromPos) insertAt -= size;
	if (listEmpties && targetPos > listPos) insertAt -= 2;
	const newList = listType.create(null, [node]);
	editor.commands.command(({ tr, dispatch }) => {
		tr.setMeta("skipTrailingNode", true);
		tr.delete(fromPos, fromPos + size);
		if (listEmpties) tr.delete(listPos, listPos + 2);
		tr.insert(insertAt, newList);
		tr.setSelection(
			TextSelection.near(
				tr.doc.resolve(Math.min(insertAt + 1, tr.doc.content.size)),
			),
		);
		if (dispatch) dispatch(tr);
		return true;
	});
	return true;
}

export function splitListAt(
	editor: Editor,
	listDocIndex: number,
	splitPos: number,
	blockFrom: number,
): boolean {
	const { doc } = editor.state;
	if (listDocIndex < 0 || listDocIndex >= doc.childCount) return false;
	if (blockFrom < 0 || blockFrom >= doc.childCount) return false;
	if (listDocIndex === blockFrom) return false;
	const list = doc.child(listDocIndex);
	const blockNode = doc.child(blockFrom);
	if (!isListType(list.type.name) || isListType(blockNode.type.name))
		return false;
	const items: PMNode[] = [];
	let listPos = 0;
	for (let i = 0; i < listDocIndex; i += 1) listPos += doc.child(i).nodeSize;
	let splitIndex = 0;
	list.forEach((item, offset) => {
		items.push(item);
		if (listPos + 1 + offset < splitPos) splitIndex += 1;
	});
	if (splitIndex <= 0 || splitIndex >= list.childCount) return false;
	const blockSize = blockNode.nodeSize;
	let blockPos = 0;
	for (let i = 0; i < blockFrom; i += 1) blockPos += doc.child(i).nodeSize;
	const listSize = list.nodeSize;
	const firstHalf = list.type.create(list.attrs, items.slice(0, splitIndex));
	const secondHalf = list.type.create(list.attrs, items.slice(splitIndex));
	editor.commands.command(({ tr, dispatch }) => {
		tr.setMeta("skipTrailingNode", true);
		tr.delete(blockPos, blockPos + blockSize);
		const insertAt = blockPos < listPos ? listPos - blockSize : listPos;
		tr.replaceWith(
			insertAt,
			insertAt + listSize,
			Fragment.fromArray([firstHalf, blockNode, secondHalf]),
		);
		tr.setSelection(
			TextSelection.near(
				tr.doc.resolve(
					Math.min(insertAt + firstHalf.nodeSize + 1, tr.doc.content.size),
				),
			),
		);
		if (dispatch) dispatch(tr);
		return true;
	});
	return true;
}

type Unit = {
	el: HTMLElement;
	pos: number;
	size: number;
	docIndex: number;
	listType: string | null;
};

type Drop =
	| { type: "block"; to: number }
	| { type: "item"; targetPos: number; after: boolean }
	| { type: "newList"; targetIndex: number }
	| { type: "splitList"; listDocIndex: number; splitPos: number }
	| null;

function isListType(name: string): boolean {
	return name === "bulletList" || name === "orderedList";
}

function resolveDrop(us: Unit[], dragFrom: number, slot: number): Drop {
	const from = us[dragFrom];
	if (!from) return null;
	const next = slot < us.length ? us[slot] : undefined;
	const prev = slot > 0 ? us[slot - 1] : undefined;
	if (from.listType) {
		const candidates: { u: Unit; after: boolean }[] = [];
		if (next && next.listType === from.listType)
			candidates.push({ u: next, after: false });
		if (prev && prev.listType === from.listType)
			candidates.push({ u: prev, after: true });
		for (const { u, after } of candidates) {
			if (u.pos === from.pos) continue;
			if (!after && u.pos === from.pos + from.size) continue;
			if (after && u.pos + u.size === from.pos) continue;
			return { type: "item", targetPos: u.pos, after };
		}
		if (candidates.length > 0) return null;
		const childCount = us.length ? (us[us.length - 1]?.docIndex ?? -1) + 1 : 0;
		return { type: "newList", targetIndex: next ? next.docIndex : childCount };
	}
	let to: number;
	if (next) {
		if (next.listType && prev?.listType === next.listType) {
			if (prev.docIndex === next.docIndex)
				return {
					type: "splitList",
					listDocIndex: next.docIndex,
					splitPos: next.pos,
				};
			return null;
		}
		to = next.docIndex;
	} else {
		if (!prev) return null;
		to = prev.docIndex + 1;
	}
	if (to === from.docIndex || to === from.docIndex + 1) return null;
	return { type: "block", to };
}

export function registerDragHandle(editor: Editor): () => void {
	const { view } = editor;
	const handle = document.createElement("button");
	handle.type = "button";
	handle.className = "drag-handle";
	handle.setAttribute("aria-label", "Drag to reorder");
	handle.textContent = "⋮⋮";
	const indicator = document.createElement("div");
	indicator.className = "drop-indicator";
	const ghost = document.createElement("div");
	ghost.className = "drag-ghost ProseMirror";
	document.body.append(handle, indicator, ghost);
	handle.style.display = "none";
	indicator.style.display = "none";
	ghost.style.display = "none";

	let dragFrom = -1;
	let dragSlot = -1;
	let hoverIndex = -1;
	let grabDX = 0;
	let grabDY = 0;

	const units = (): Unit[] => {
		const els: HTMLElement[] = [];
		for (const child of Array.from(view.dom.children)) {
			const el = child as HTMLElement;
			if (el.tagName === "UL" || el.tagName === "OL") {
				for (const li of Array.from(el.children)) {
					if (li.tagName === "LI") els.push(li as HTMLElement);
				}
			} else {
				els.push(el);
			}
		}
		const out: Unit[] = [];
		let i = 0;
		let docIndex = -1;
		editor.state.doc.forEach((node, pos) => {
			docIndex += 1;
			if (isListType(node.type.name)) {
				node.forEach((item, offset) => {
					const el = els[i];
					i += 1;
					if (el)
						out.push({
							el,
							pos: pos + 1 + offset,
							size: item.nodeSize,
							docIndex,
							listType: node.type.name,
						});
				});
			} else {
				const el = els[i];
				i += 1;
				if (el)
					out.push({
						el,
						pos,
						size: node.nodeSize,
						docIndex,
						listType: null,
					});
			}
		});
		return out;
	};

	const boundaries = (): number[] => {
		const us = units();
		const mids: number[] = [];
		for (let i = 1; i < us.length; i += 1) {
			const prev = us[i - 1]?.el.getBoundingClientRect();
			const next = us[i]?.el.getBoundingClientRect();
			if (!prev || !next) continue;
			mids.push((prev.bottom + next.top) / 2);
		}
		return mids;
	};

	const slotAt = (y: number): number => {
		const us = units();
		const mids = boundaries();
		let slot = 0;
		while (slot < mids.length) {
			const mid = mids[slot];
			if (mid === undefined || y <= mid) break;
			slot += 1;
		}
		const last = us[us.length - 1];
		if (last && y > last.el.getBoundingClientRect().bottom) return us.length;
		return slot;
	};

	const hideHandle = () => {
		handle.style.display = "none";
		hoverIndex = -1;
	};

	const showHandle = (index: number) => {
		const unit = units()[index];
		if (!unit) {
			hideHandle();
			return;
		}
		const rect = unit.el.getBoundingClientRect();
		const host = unit.listType
			? unit.el.parentElement?.getBoundingClientRect()
			: null;
		handle.style.left = `${(host ?? rect).left - 26}px`;
		handle.style.top = `${rect.top + rect.height / 2}px`;
		handle.style.display = "block";
		hoverIndex = index;
	};

	const showIndicator = (slot: number) => {
		const us = units();
		const unit = us[Math.min(slot, us.length - 1)];
		if (!unit) return;
		const rect = unit.el.getBoundingClientRect();
		const mids = boundaries();
		const top =
			slot === 0
				? rect.top
				: slot >= us.length
					? rect.bottom
					: (mids[slot - 1] ?? rect.top);
		indicator.style.left = `${rect.left}px`;
		indicator.style.width = `${rect.width}px`;
		indicator.style.top = `${top}px`;
		indicator.style.display = "block";
	};

	const updateIndicator = (slot: number) => {
		if (resolveDrop(units(), dragFrom, slot)) {
			showIndicator(slot);
		} else {
			indicator.style.display = "none";
		}
	};

	const onMouseMove = (event: MouseEvent) => {
		if (dragFrom >= 0) return;
		const rect = view.dom.getBoundingClientRect();
		const outside =
			event.clientX < rect.left - 40 ||
			event.clientX > rect.right + 40 ||
			event.clientY < rect.top ||
			event.clientY > rect.bottom;
		if (outside) {
			hideHandle();
			return;
		}
		showHandle(Math.min(slotAt(event.clientY), units().length - 1));
	};

	const onMouseDown = (event: MouseEvent) => {
		if (hoverIndex < 0) return;
		event.preventDefault();
		dragFrom = hoverIndex;
		dragSlot = hoverIndex;
		const unit = units()[dragFrom];
		if (unit) {
			const rect = unit.el.getBoundingClientRect();
			grabDX = event.clientX - rect.left;
			grabDY = event.clientY - rect.top;
			ghost.style.width = `${rect.width}px`;
			ghost.replaceChildren(unit.el.cloneNode(true));
			unit.el.classList.add("dragging");
		}
		hideHandle();
		updateIndicator(dragSlot);
		ghost.style.display = "block";
		moveGhost(event.clientX, event.clientY);
	};

	const moveGhost = (x: number, y: number) => {
		ghost.style.left = `${x - grabDX}px`;
		ghost.style.top = `${y - grabDY}px`;
	};

	const onDocMouseMove = (event: MouseEvent) => {
		if (dragFrom < 0) return;
		dragSlot = slotAt(event.clientY);
		updateIndicator(dragSlot);
		moveGhost(event.clientX, event.clientY);
	};

	const onDocMouseUp = () => {
		if (dragFrom < 0) return;
		const us = units();
		const from = dragFrom;
		const slot = dragSlot;
		us[from]?.el.classList.remove("dragging");
		indicator.style.display = "none";
		ghost.style.display = "none";
		dragFrom = -1;
		dragSlot = -1;
		const unit = us[from];
		const drop = resolveDrop(us, from, slot);
		if (!unit || !drop) return;
		if (drop.type === "item") {
			moveListItem(editor, unit.pos, drop.targetPos, drop.after);
		} else if (drop.type === "newList") {
			moveListItemToNewList(editor, unit.pos, drop.targetIndex);
		} else if (drop.type === "splitList") {
			splitListAt(editor, drop.listDocIndex, drop.splitPos, unit.docIndex);
		} else {
			moveBlockMergingLists(editor, unit.docIndex, drop.to);
		}
	};

	document.addEventListener("mousemove", onMouseMove);
	handle.addEventListener("mousedown", onMouseDown);
	document.addEventListener("mousemove", onDocMouseMove);
	document.addEventListener("mouseup", onDocMouseUp);

	return () => {
		document.removeEventListener("mousemove", onMouseMove);
		handle.removeEventListener("mousedown", onMouseDown);
		document.removeEventListener("mousemove", onDocMouseMove);
		document.removeEventListener("mouseup", onDocMouseUp);
		handle.remove();
		indicator.remove();
		ghost.remove();
	};
}
