import type { Editor } from "@tiptap/core";
import { type RefObject, useEffect } from "react";

function attachEditorRef(target: RefObject<Editor | null> | undefined, pageEditor: Editor | null) {
    if (!target) {
        return;
    }
    target.current = pageEditor;
    return () => {
        target.current = null;
    };
}

function useEditorRef(target: RefObject<Editor | null> | undefined, pageEditor: Editor | null): void {
    useEffect(() => attachEditorRef(target, pageEditor), [target, pageEditor]);
}

export { useEditorRef };
