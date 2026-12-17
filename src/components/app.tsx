import type { ReactElement } from "react";
import { Breadcrumbs } from "./page/breadcrumbs";
import { usePageId, usePageUrl } from "./page/use-page-address";
import { EditButton } from "./page/edit-button";
import { RestoreButton } from "./page/restore-button";
import { PageBody } from "./page/page-body";
import { useAllPages } from "./page/use-all-pages";
import { useEditing } from "./page/use-editing";
import { useOpenPage } from "./page/use-open-page";
import { useSubpageLinks } from "./page/use-subpage-links";

export default function App(): ReactElement {
    const pageIdFromAddress = usePageId();
    const pageId = pageIdFromAddress || "home";
    const { pageList, hasLocalEdits } = useAllPages();
    const { pageState, saveEditsLocally } = useOpenPage(pageIdFromAddress);
    const { isEditing, editor, toggleEditing } = useEditing();

    useSubpageLinks();
    usePageUrl(pageId, pageState.kind === "ready");

    const toolbar = <EditButton isEditing={isEditing} onToggle={toggleEditing} />;
    const restore = isEditing && hasLocalEdits && <RestoreButton />;
    const crumbs = <Breadcrumbs pageList={pageList} pageId={pageId} />;
    const bodyProps = { pageId, pageState, isEditing, editor, onContentChange: saveEditsLocally };
    const body = <PageBody {...bodyProps} />;

    const children = [toolbar, restore, crumbs, body];

    return <div className="app">{children}</div>;
}
