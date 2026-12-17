import type { ReactElement } from "react";
import { useCurrentPageId } from "../lib/router";
import { Breadcrumbs } from "./page/breadcrumbs";
import { EditButton, RestoreButton } from "./page/page-chrome";
import { PageBody } from "./page/page-body";
import { useEditing } from "./page/use-editing";
import { usePageUrl } from "./page/use-page-url";
import { usePageView } from "./page/use-page-view";
import { useSubpageLinks } from "./page/use-subpage-links";

export default function App(): ReactElement {
    const currentPageId = useCurrentPageId();
    const pageId = currentPageId || "home";
    const { hasLocalEdits, pageState, breadcrumbs, saveEditsLocally } = usePageView(currentPageId);
    const { isEditing, editor, toggleEditing } = useEditing();

    useSubpageLinks();
    usePageUrl(pageId, pageState.kind === "ready");

    return (
        <div className="app">
            <EditButton isEditing={isEditing} onToggle={toggleEditing} />
            {isEditing && hasLocalEdits && <RestoreButton />}
            <Breadcrumbs breadcrumbs={breadcrumbs} />
            <PageBody
                pageId={pageId}
                pageState={pageState}
                isEditing={isEditing}
                editor={editor}
                onContentChange={saveEditsLocally}
            />
        </div>
    );
}

export { handleSubpageMousedown } from "./page/use-subpage-links";
