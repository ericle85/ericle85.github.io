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

interface MenuItemOptions {
    title: string;
    hint?: string | null;
    active: boolean;
    onClick: () => void;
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

export { createMenuPopup, footerElement, menuItemButton };
export type { MenuItemOptions };
