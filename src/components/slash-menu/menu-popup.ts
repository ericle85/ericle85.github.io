interface MenuEntry {
    title: string;
    hint?: string | null;
}

interface MenuItemOptions extends MenuEntry {
    active: boolean;
    onClick: () => void;
}

function createMenuPopup(): HTMLDivElement {
    const popup = document.createElement("div");
    popup.className = "slash-menu";
    popup.addEventListener("mousedown", (event) => event.preventDefault());
    return popup;
}

function itemClassName(active: boolean): string {
    if (active) {
        return "slash-item active";
    }
    return "slash-item";
}

function menuItemButton(options: MenuItemOptions): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = itemClassName(options.active);
    const title = document.createElement("span");
    title.className = "slash-item-title";
    title.textContent = options.title;
    button.append(title);
    if (options.hint) {
        const hint = document.createElement("span");
        hint.className = "slash-item-hint";
        hint.textContent = options.hint;
        button.append(hint);
    }
    button.addEventListener("click", options.onClick);
    return button;
}

function footerElement(): HTMLDivElement {
    const footer = document.createElement("div");
    footer.className = "slash-footer";
    const label = document.createElement("span");
    label.textContent = "Close menu";
    const key = document.createElement("span");
    key.className = "slash-key";
    key.textContent = "esc";
    footer.append(label, key);
    return footer;
}

interface RenderMenuOptions<Entry extends MenuEntry> {
    popup: HTMLDivElement;
    entries: Entry[];
    activeIndex: number;
    onSelect: (entry: Entry) => void;
}

function menuButtonFor<Entry extends MenuEntry>(
    options: RenderMenuOptions<Entry>,
    entry: Entry,
    index: number,
): HTMLButtonElement {
    return menuItemButton({
        title: entry.title,
        hint: entry.hint,
        active: index === options.activeIndex,
        onClick: () => options.onSelect(entry),
    });
}

function renderMenu<Entry extends MenuEntry>(options: RenderMenuOptions<Entry>): void {
    const { popup, entries } = options;
    popup.innerHTML = "";
    const buttons = entries.map((entry, index) => menuButtonFor(options, entry, index));
    popup.append(...buttons, footerElement());
}

function cycleIndex(index: number, delta: number, length: number): number {
    if (length === 0) {
        return 0;
    }
    return (index + delta + length) % length;
}

export { createMenuPopup, cycleIndex, footerElement, menuItemButton, renderMenu };
export type { MenuEntry, RenderMenuOptions };
