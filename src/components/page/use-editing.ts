import type { Editor } from "@tiptap/core";
import { type RefObject, useRef, useState } from "react";
import { usePageKeydown } from "./use-page-keydown";

interface PageEditing {
    isEditing: boolean;
    editor: RefObject<Editor | null>;
    toggleEditing: () => void;
}

function useEditing(): PageEditing {
    const [isEditing, setIsEditing] = useState(false);
    const editor = useRef<Editor | null>(null);
    usePageKeydown(isEditing, editor, setIsEditing);
    const toggleEditing = () => setIsEditing((value) => !value);
    return { isEditing, editor, toggleEditing };
}

export { useEditing };
