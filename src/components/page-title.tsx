import type { Editor } from "@tiptap/core";
import type { ChangeEvent, KeyboardEvent, ReactElement, RefObject } from "react";
import { insertBlockAtTop } from "../lib/editor";
import { setTitle } from "../lib/store";

interface PageTitleProps {
    title: string;
    slug: string;
    editing: boolean;
    editorRef: RefObject<Editor | null>;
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

function commitTitle(event: KeyboardEvent<HTMLInputElement>, editorRef: RefObject<Editor | null>) {
    if (!isCommitKey(event)) {
        return;
    }
    event.preventDefault();
    const editor = editorRef.current;
    if (editor) {
        insertBlockAtTop(editor);
    }
}

function titleInputProps(title: string, slug: string, editorRef: RefObject<Editor | null>) {
    return {
        className: "page-title",
        value: title,
        placeholder: "New page",
        "aria-label": "Page title",
        onChange: (event: ChangeEvent<HTMLInputElement>) => setTitle(slug, event.target.value),
        onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => commitTitle(event, editorRef),
    };
}

function PageTitleDisplay({ title, slug, editing, editorRef }: PageTitleProps): ReactElement {
    if (editing) {
        return <input {...titleInputProps(title, slug, editorRef)} />;
    }
    return <h1 className="page-title">{title}</h1>;
}

export { PageTitleDisplay };
