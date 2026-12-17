import type { Editor } from "@tiptap/core";
import { type RefObject, useEffect, useRef, useState } from "react";
import { attachKeydownHandler } from "../page-keydown";

interface PageEditing {
    isEditing: boolean;
    editor: RefObject<Editor | null>;
    toggleEditing: () => void;
}

function useEditing(): PageEditing {
    const [isEditing, setIsEditing] = useState(false);
    const editor = useRef<Editor | null>(null);
    useEffect(() => attachKeydownHandler(isEditing, editor, () => setIsEditing(false)), [isEditing]);
    const toggleEditing = () => setIsEditing((value) => !value);
    return { isEditing, editor, toggleEditing };
}

export { useEditing };
