import type { Editor } from "@tiptap/core";
import { posOfIndex } from "./drag-handle";

export function registerSelectionRect(editor: Editor): () => void {
	const { view } = editor;
	const rect = document.createElement("div");
	rect.className = "selection-rect";
	rect.style.display = "none";
	document.body.append(rect);

	let startX = 0;
	let startY = 0;
	let dragging = false;
	let moved = false;

	const blockEls = (): HTMLElement[] =>
		Array.from(view.dom.children) as HTMLElement[];

	const clearHighlight = () => {
		for (const el of blockEls()) el.classList.remove("selected-block");
	};

	const intersecting = (x0: number, y0: number, x1: number, y1: number) => {
		const left = Math.min(x0, x1);
		const right = Math.max(x0, x1);
		const top = Math.min(y0, y1);
		const bottom = Math.max(y0, y1);
		clearHighlight();
		const indices: number[] = [];
		blockEls().forEach((el, i) => {
			const r = el.getBoundingClientRect();
			if (
				r.right > left &&
				r.left < right &&
				r.bottom > top &&
				r.top < bottom
			) {
				indices.push(i);
				el.classList.add("selected-block");
			}
		});
		return indices;
	};

	const highlight = (x0: number, y0: number, x1: number, y1: number) => {
		const left = Math.min(x0, x1);
		const top = Math.min(y0, y1);
		rect.style.left = `${left}px`;
		rect.style.top = `${top}px`;
		rect.style.width = `${Math.abs(x1 - x0)}px`;
		rect.style.height = `${Math.abs(y1 - y0)}px`;
		rect.style.display = "block";
		return intersecting(x0, y0, x1, y1);
	};

	const markSelected = (indices: number[]) => {
		clearHighlight();
		const els = blockEls();
		for (const i of indices) els[i]?.classList.add("selected-block");
	};

	const onMouseDown = (event: MouseEvent) => {
		if (event.button !== 0) return;
		const target = event.target as HTMLElement | null;
		if (target?.closest(".drag-handle, .slash-menu")) return;
		startX = event.clientX;
		startY = event.clientY;
		dragging = true;
		moved = false;
		document.addEventListener("mousemove", onMouseMove);
		document.addEventListener("mouseup", onMouseUp);
	};

	const onMouseMove = (event: MouseEvent) => {
		if (!dragging) return;
		if (
			!moved &&
			Math.abs(event.clientX - startX) + Math.abs(event.clientY - startY) < 1
		)
			return;
		moved = true;
		event.preventDefault();
		window.getSelection()?.removeAllRanges();
		highlight(startX, startY, event.clientX, event.clientY);
	};

	const onMouseUp = (event: MouseEvent) => {
		document.removeEventListener("mousemove", onMouseMove);
		document.removeEventListener("mouseup", onMouseUp);
		rect.style.display = "none";
		if (!dragging) return;
		dragging = false;
		if (!moved) {
			clearHighlight();
			return;
		}
		event.preventDefault();
		document.addEventListener(
			"click",
			(event) => {
				event.preventDefault();
				event.stopPropagation();
			},
			{ capture: true, once: true },
		);
		const indices = intersecting(startX, startY, event.clientX, event.clientY);
		const first = indices[0];
		const last = indices[indices.length - 1];
		if (first === undefined || last === undefined) return;
		const { doc } = editor.state;
		const from = posOfIndex(doc, first);
		const to = posOfIndex(doc, last + 1);
		editor.commands.setTextSelection({ from, to });
		markSelected(indices);
	};

	document.addEventListener("mousedown", onMouseDown);

	return () => {
		document.removeEventListener("mousedown", onMouseDown);
		document.removeEventListener("mousemove", onMouseMove);
		document.removeEventListener("mouseup", onMouseUp);
		rect.remove();
		clearHighlight();
	};
}
