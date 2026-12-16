interface DragScroll {
    update: (event: MouseEvent) => void;
    stop: () => void;
}

function scrollDelta(y: number, height: number): number {
    const edge = Math.min(64, height / 4);
    const above = Math.max(0, edge - y);
    const below = Math.max(0, y - (height - edge));
    return Math.max(-18, Math.min(18, (below - above) / 4));
}

function createDragScroll(onScroll: (event: MouseEvent) => void): DragScroll {
    let pointer: MouseEvent | null = null;
    let frame = 0;
    const tick = () => {
        frame = 0;
        if (!pointer) {
            return;
        }
        const dy = scrollDelta(pointer.clientY, window.innerHeight);
        const previous = window.scrollY;
        if (dy === 0) {
            return;
        }
        window.scrollBy(0, dy);
        if (window.scrollY !== previous) {
            onScroll(pointer);
            frame = requestAnimationFrame(tick);
        }
    };
    const update = (event: MouseEvent) => {
        pointer = event;
        if (!frame && scrollDelta(event.clientY, window.innerHeight) !== 0) {
            frame = requestAnimationFrame(tick);
        }
    };
    const stop = () => {
        pointer = null;
        cancelAnimationFrame(frame);
        frame = 0;
    };
    return { update, stop };
}

export { createDragScroll, type DragScroll };
