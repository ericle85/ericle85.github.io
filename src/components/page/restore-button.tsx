import type { ReactElement } from "react";
import { clearDraft } from "../../lib/store";

async function restoreAllPages(): Promise<void> {
    await clearDraft();
    globalThis.location.reload();
}

function RestoreButton(): ReactElement {
    const buttonProps = {
        className: "restore-btn",
        type: "button" as const,
        onClick: restoreAllPages,
        "aria-label": "restore all pages",
    };
    return <button {...buttonProps}>Restore all pages</button>;
}

export { RestoreButton };
