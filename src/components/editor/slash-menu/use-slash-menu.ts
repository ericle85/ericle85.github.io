import type { Editor } from "@tiptap/core";
import { useEffect } from "react";
import { registerSlashMenu } from "./slash-menu";

function attachSlashMenu(editor: Editor | null, pageId: string): void {
    if (!editor) {
        return;
    }
    registerSlashMenu(editor, pageId);
}

function useSlashMenu(editor: Editor | null, pageId: string): void {
    useEffect(() => attachSlashMenu(editor, pageId), [editor, pageId]);
}

export { useSlashMenu };
