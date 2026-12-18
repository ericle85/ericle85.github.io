const HOVER_CLASS = "pointer-hover";
const state = { x: 0, y: 0, inside: false, hovered: null };

function anchorUnderPointer(x, y) {
    const element = document.elementFromPoint(x, y);
    if (!element) {
        return null;
    }
    return element.closest("a[data-subpage]");
}

function setHovered(next) {
    if (state.hovered === next) {
        return;
    }
    if (state.hovered) {
        state.hovered.classList.remove(HOVER_CLASS);
    }
    state.hovered = next;
    if (next) {
        next.classList.add(HOVER_CLASS);
    }
}

function refreshHover() {
    if (!state.inside) {
        setHovered(null);
        return;
    }
    setHovered(anchorUnderPointer(state.x, state.y));
}

function handleMouseMove(event) {
    state.x = event.clientX;
    state.y = event.clientY;
    state.inside = true;
    refreshHover();
}

function handleMouseOut(event) {
    if (event.relatedTarget === null) {
        state.inside = false;
        refreshHover();
    }
}

document.addEventListener("mousemove", handleMouseMove);
document.addEventListener("mouseout", handleMouseOut, true);
document.addEventListener("scroll", refreshHover, true);

export { HOVER_CLASS };
