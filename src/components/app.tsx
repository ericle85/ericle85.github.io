import type { ReactElement } from "react";
import { usePageId } from "../lib/router";
import { useAllPages } from "../lib/store";
import { Breadcrumbs } from "./page/breadcrumbs";
import { EditButton, RestoreButton } from "./page/page-chrome";
import { PageBody } from "./page/page-body";
import { useEditing } from "./page/use-editing";
import { useOpenPage } from "./page/use-open-page";
import { usePageUrl } from "./page/use-page-url";
import { useSubpageLinks } from "./page/use-subpage-links";

export default function App(): ReactElement {
    const pageIdFromAddress = usePageId();
    const pageId = pageIdFromAddress || "home";
    const { pageList, hasLocalEdits } = useAllPages();
    const { pageState, saveEditsLocally } = useOpenPage(pageIdFromAddress);
    const { isEditing, editor, toggleEditing } = useEditing();

    useSubpageLinks();
    usePageUrl(pageId, pageState.kind === "ready");

    return (
        <div className="app">
            <EditButton isEditing={isEditing} onToggle={toggleEditing} />
            {isEditing && hasLocalEdits && <RestoreButton />}
            <Breadcrumbs pageList={pageList} pageId={pageId} />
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
