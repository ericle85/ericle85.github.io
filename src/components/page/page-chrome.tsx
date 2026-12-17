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
    return (
        <button className="edit-btn" type="button" onClick={onToggle} aria-label={aria}>
            {label}
        </button>
    );
}

async function restoreAll(): Promise<void> {
    await clearDraft();
    globalThis.location.reload();
}

function RestoreButton(): ReactElement {
    return (
        <button className="restore-btn" type="button" onClick={restoreAll} aria-label="restore all pages">
            Restore all pages
        </button>
    );
}

function notFoundNavigate(event: ReactMouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    navigate("home");
}

function NotFound(): ReactElement {
    return (
        <p>
            Page not found.{" "}
            <a href="/" onClick={notFoundNavigate}>
                Back home
            </a>
        </p>
    );
}

export { EditButton, RestoreButton, NotFound };
