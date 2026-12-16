import type { Editor } from "@tiptap/core";
import { type EditorState, PluginKey, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { getManifest } from "../../lib/store";

interface PickerState {
    active: boolean;
    query: string;
    blockPos: number;
}

type PickerMeta = { type: "open"; blockPos: number } | { type: "close" } | { type: "query"; query: string };

interface PageChoice {
    kind: "new" | "existing";
    title: string;
    slug: string;
}

interface PagePickerController {
    open: (currentSlug: string) => void;
    close: () => void;
    sync: (state: PickerState) => void;
    move: (delta: number) => void;
    choose: () => void;
    typeText: (text: string) => void;
    backspace: () => void;
}

const inactiveState: PickerState = { active: false, query: "", blockPos: -1 };

const pagePickerKey = new PluginKey<PickerState>("pagePicker");

const controllers = new WeakMap<Editor, PagePickerController>();
const activeViews = new Set<EditorView>();

function pagePickerState(state: EditorState): PickerState | null {
    return pagePickerKey.getState(state) ?? null;
}

function isPagePickerOpen(): boolean {
    return activeViews.size > 0;
}

function filterPageChoices(query: string, currentSlug = ""): PageChoice[] {
    const needle = query.trim().toLowerCase();
    const existing = getManifest()
        .filter((entry) => entry.slug !== currentSlug)
        .filter((entry) => !needle || entry.title.toLowerCase().includes(needle))
        .map((entry): PageChoice => ({ kind: "existing", title: entry.title, slug: entry.slug }));
    return [{ kind: "new", title: "New page", slug: "" }, ...existing];
}

function normalizeMeta(meta: unknown): PickerMeta | null {
    if (meta === null || typeof meta !== "object") {
        return null;
    }
    return meta as PickerMeta;
}

function applyQuery(previous: PickerState, query: string): PickerState {
    if (!previous.active) {
        return previous;
    }
    return { ...previous, query };
}

function applyPickerTransaction(tr: Transaction, previous: PickerState): PickerState {
    const meta = normalizeMeta(tr.getMeta(pagePickerKey));
    if (meta?.type === "open") {
        return { active: true, query: "", blockPos: meta.blockPos };
    }
    if (meta?.type === "close") {
        return inactiveState;
    }
    if (meta?.type === "query") {
        return applyQuery(previous, meta.query);
    }
    if (!previous.active) {
        return previous;
    }
    const { $from, empty } = tr.selection;
    if (tr.docChanged || !empty || $from.before($from.depth) !== previous.blockPos) {
        return inactiveState;
    }
    return previous;
}

function currentBlockPos(state: EditorState): number {
    const { $from } = state.selection;
    return $from.before($from.depth);
}

export {
    activeViews,
    applyPickerTransaction,
    controllers,
    currentBlockPos,
    filterPageChoices,
    inactiveState,
    isPagePickerOpen,
    pagePickerKey,
    pagePickerState,
};
export type { PageChoice, PagePickerController, PickerMeta, PickerState };
