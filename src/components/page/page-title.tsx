import type { Editor } from "@tiptap/core";
import type { ChangeEvent, KeyboardEvent, ReactElement, RefObject } from "react";
import { insertBlockAtTop } from "../../lib/editor";
import { setTitle } from "../../lib/store";

interface PageTitleProps {
    title: string;
    pageId: string;
    isEditing: boolean;
    editor?: RefObject<Editor | null>;
}

function isCommitKey(event: KeyboardEvent<HTMLInputElement>): boolean {
    return (
        event.key === "Enter" &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.nativeEvent.isComposing
    );
}

function commitTitle(event: KeyboardEvent<HTMLInputElement>, editor?: RefObject<Editor | null>) {
    if (!isCommitKey(event)) {
        return;
    }
    event.preventDefault();
    const liveEditor = editor?.current;
    if (liveEditor) {
        insertBlockAtTop(liveEditor);
    }
}

function PageTitleDisplay({ title, pageId, isEditing, editor }: PageTitleProps): ReactElement {
    if (!isEditing) {
        return <h1 className="page-title">{title}</h1>;
    }
    const inputProps = {
        className: "page-title",
        value: title,
        placeholder: "New page",
        "aria-label": "Page title",
        onChange: (event: ChangeEvent<HTMLInputElement>) => setTitle(pageId, event.target.value),
        onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => commitTitle(event, editor),
    };
    return <input {...inputProps} />;
}

export { PageTitleDisplay };
