import type { Editor } from "@tiptap/core";
import { type RefObject, useCallback, useEffect } from "react";
import { attachKeydownHandler } from "../page-keydown";

function usePageKeydown(
    isEditing: boolean,
    editor: RefObject<Editor | null>,
    setIsEditing: (editing: boolean) => void,
): void {
    const exitEditing = useCallback(() => setIsEditing(false), [setIsEditing]);
    useEffect(() => attachKeydownHandler(isEditing, editor, exitEditing), [isEditing, editor, exitEditing]);
}

export { usePageKeydown };
