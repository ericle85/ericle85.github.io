import type { ReactElement } from "react";

function editLabels(isEditing: boolean): { label: string; ariaLabel: string } {
    if (isEditing) {
        return { label: "✓", ariaLabel: "done editing" };
    }
    return { label: "✏️", ariaLabel: "edit page" };
}

function EditButton({ isEditing, onToggle }: { isEditing: boolean; onToggle: () => void }): ReactElement {
    const { label, ariaLabel } = editLabels(isEditing);
    const buttonProps = { className: "edit-btn", type: "button" as const, onClick: onToggle, "aria-label": ariaLabel };
    return <button {...buttonProps}>{label}</button>;
}

export { EditButton };
