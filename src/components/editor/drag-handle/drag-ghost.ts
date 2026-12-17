type MoveGhost = (event: MouseEvent) => void;

function createDragGhost(): HTMLElement {
    const ghost = document.createElement("div");
    ghost.className = "drag-ghost ProseMirror";
    ghost.inert = true;
    ghost.style.display = "none";
    document.body.append(ghost);
    return ghost;
}

function cloneForGhost(block: HTMLElement): HTMLElement {
    const clone = block.cloneNode(true) as HTMLElement;
    clone.classList.remove("selected-block", "dragging");
    return clone;
}

function liftGhost(ghost: HTMLElement, blocks: [HTMLElement, ...HTMLElement[]], start: MouseEvent): MoveGhost {
    const { left, top, width } = blocks[0].getBoundingClientRect();
    const dx = start.clientX - left;
    const dy = start.clientY - top;
    ghost.style.width = `${width}px`;
    ghost.replaceChildren(...blocks.map(cloneForGhost));
    return ({ clientX, clientY }) => {
        ghost.style.left = `${clientX - dx}px`;
        ghost.style.top = `${clientY - dy}px`;
        ghost.style.display = "block";
    };
}

export { createDragGhost, liftGhost, type MoveGhost };
