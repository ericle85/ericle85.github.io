import type { Editor, JSONContent } from "@tiptap/core";
import type { ReactElement, RefObject } from "react";
import { PageContent } from "./page-content";
import { NotFound } from "./page-chrome";
import type { PageState } from "./use-open-page";

interface PageBodyProps {
    pageId: string;
    pageState: PageState;
    isEditing: boolean;
    editor: RefObject<Editor | null>;
    onContentChange: (content: JSONContent) => void;
}

function PageBody({ pageState, ...pageProps }: PageBodyProps): ReactElement | null {
    if (pageState.kind === "loading") {
        return null;
    }
    if (pageState.kind === "missing") {
        return <NotFound />;
    }
    return <PageContent {...pageProps} content={pageState.content} />;
}

export { PageBody };
