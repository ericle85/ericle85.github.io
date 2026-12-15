import type { Editor } from "@tiptap/core";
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

	const blocks = () => Array.from(view.dom.children) as HTMLElement[];

	const boundaries = (): number[] => {
		const children = blocks();
		const mids: number[] = [];
		for (let i = 1; i < children.length; i += 1) {
			const prev = children[i - 1];
			const next = children[i];
			if (!prev || !next) continue;
			mids.push(
				(prev.getBoundingClientRect().bottom +
					next.getBoundingClientRect().top) /
					2,
			);
		}
		return mids;
	};

	const slotAt = (y: number): number => {
		const children = blocks();
		const mids = boundaries();
		let slot = 0;
		while (slot < mids.length) {
			const mid = mids[slot];
			if (mid === undefined || y <= mid) break;
			slot += 1;
		}
		const last = children[children.length - 1];
		if (last && y > last.getBoundingClientRect().bottom) return children.length;
		return slot;
	};

	const hideHandle = () => {
		handle.style.display = "none";
		hoverIndex = -1;
	};

	const showHandle = (index: number) => {
		const el = blocks()[index];
		if (!el) {
			hideHandle();
			return;
		}
		const rect = el.getBoundingClientRect();
		handle.style.left = `${rect.left - 26}px`;
		handle.style.top = `${rect.top + rect.height / 2}px`;
		handle.style.display = "block";
		hoverIndex = index;
	};

	const showIndicator = (slot: number) => {
		const children = blocks();
		const el = children[Math.min(slot, children.length - 1)];
		if (!el) return;
		const rect = el.getBoundingClientRect();
		const mids = boundaries();
		const top =
			slot === 0
				? rect.top
				: slot >= children.length
					? rect.bottom
					: (mids[slot - 1] ?? rect.top);
		indicator.style.left = `${rect.left}px`;
		indicator.style.width = `${rect.width}px`;
		indicator.style.top = `${top}px`;
		indicator.style.display = "block";
	};

	const updateIndicator = (slot: number) => {
		if (slot === dragFrom || slot === dragFrom + 1) {
			indicator.style.display = "none";
		} else {
			showIndicator(slot);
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
		showHandle(Math.min(slotAt(event.clientY), blocks().length - 1));
	};

	const onMouseDown = (event: MouseEvent) => {
		if (hoverIndex < 0) return;
		event.preventDefault();
		dragFrom = hoverIndex;
		dragSlot = hoverIndex;
		const el = blocks()[dragFrom];
		if (el) {
			const rect = el.getBoundingClientRect();
			grabDX = event.clientX - rect.left;
			grabDY = event.clientY - rect.top;
			ghost.style.width = `${rect.width}px`;
			ghost.replaceChildren(el.cloneNode(true));
			el.classList.add("dragging");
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
		const from = dragFrom;
		const slot = dragSlot;
		blocks()[from]?.classList.remove("dragging");
		indicator.style.display = "none";
		ghost.style.display = "none";
		dragFrom = -1;
		dragSlot = -1;
		moveBlock(editor, from, slot);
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
