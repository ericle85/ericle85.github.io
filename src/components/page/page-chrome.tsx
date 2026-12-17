import type { MouseEvent as ReactMouseEvent, ReactElement } from "react";
import { navigate } from "../../lib/router";
import { clearDraft } from "../../lib/store";

function editLabels(isEditing: boolean): { label: string; aria: string } {
    if (isEditing) {
        return { label: "✓", aria: "done editing" };
    }
    return { label: "✏️", aria: "edit page" };
}

function EditButton({ isEditing, onToggle }: { isEditing: boolean; onToggle: () => void }): ReactElement {
    const { label, aria } = editLabels(isEditing);
    const buttonProps = { className: "edit-btn", type: "button" as const, onClick: onToggle, "aria-label": aria };
    return <button {...buttonProps}>{label}</button>;
}

async function restoreAll(): Promise<void> {
    await clearDraft();
    globalThis.location.reload();
}

function RestoreButton(): ReactElement {
    const buttonProps = {
        className: "restore-btn",
        type: "button" as const,
        onClick: restoreAll,
        "aria-label": "restore all pages",
    };
    return <button {...buttonProps}>Restore all pages</button>;
}

function notFoundNavigate(event: ReactMouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    navigate("home");
}

function NotFound(): ReactElement {
    const linkProps = { href: "/", onClick: notFoundNavigate };
    const homeLink = <a {...linkProps}>Back home</a>;
    const content = ["Page not found. ", homeLink];

    return <p>{content}</p>;
}

export { EditButton, RestoreButton, NotFound };
