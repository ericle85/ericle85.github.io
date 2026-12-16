import type { Editor, JSONContent } from "@tiptap/core";
import {
    type MouseEvent as ReactMouseEvent,
    type ReactElement,
    type RefObject,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { breadcrumbTrail } from "../lib/nav";
import { navigate, replaceUrl, useSlug } from "../lib/router";
import {
    ensureLoaded,
    flushAutoSlug,
    flushDrafts,
    getDoc,
    getManifest,
    loadDoc,
    previewSlug,
    resolveSlug,
    setDoc,
    subscribe,
    wasRenamed,
} from "../lib/store";
import { Breadcrumbs } from "./breadcrumbs";
import { indentText, outdentText } from "./editor/indent";
import { PageEditor } from "./editor/page-editor";
import { PageTitleDisplay } from "./page-title";
import { isSlashMenuOpen } from "./slash-menu/slash-menu";

interface PageState {
    slug: string;
    doc: JSONContent;
}

interface PageSetters {
    setPage: (page: PageState | null) => void;
    setNotFound: (found: boolean) => void;
}

interface LoadState {
    cancelled: boolean;
}

interface BodyOptions {
    notFound: boolean;
    ready: boolean;
    page: PageState | null;
    slug: string;
    title: string;
    editing: boolean;
    editorRef: RefObject<Editor | null>;
    onDocChange: (doc: JSONContent) => void;
}

async function fetchPage(slug: string): Promise<PageState | null> {
    await ensureLoaded();
    const doc = getDoc(slug);
    if (doc) {
        return { slug, doc };
    }
    const found = await loadDoc(slug);
    if (!found) {
        return null;
    }
    const loaded = getDoc(slug);
    if (!loaded) {
        return null;
    }
    return { slug, doc: loaded };
}

function applyLoadedPage(result: PageState | null, state: LoadState, setters: PageSetters) {
    if (state.cancelled) {
        return;
    }
    if (!result) {
        setters.setPage(null);
        setters.setNotFound(true);
        return;
    }
    setters.setPage(result);
}

async function loadAndApply(slug: string, state: LoadState, setters: PageSetters) {
    const result = await fetchPage(slug);
    applyLoadedPage(result, state, setters);
}

function handleSubpageClick(event: MouseEvent) {
    const { target } = event;
    if (!(target instanceof HTMLElement)) {
        return;
    }
    const anchor = target.closest<HTMLElement>("a[data-subpage]");
    if (!anchor) {
        return;
    }
    event.preventDefault();
    const { subpage } = anchor.dataset;
    if (subpage) {
        navigate(subpage);
    }
}

function handleSubpageMousedown(event: MouseEvent): void {
    if (event.button !== 0) {
        return;
    }
    const { target } = event;
    if (target instanceof HTMLElement && target.closest("a[data-subpage]")) {
        event.preventDefault();
    }
}

function canIndent(editor: Editor): boolean {
    if (isSlashMenuOpen() || !editor.isFocused) {
        return false;
    }
    const { $from } = editor.state.selection;
    if ($from.parent.type.name !== "paragraph") {
        return false;
    }
    if (!editor.isActive("listItem")) {
        return true;
    }
    const depth = $from.depth - 1;
    return depth > 0 && $from.node(depth).type.name === "listItem" && $from.index(depth) > 0;
}

function indentOrOutdent(event: KeyboardEvent, editor: Editor) {
    event.preventDefault();
    if (event.shiftKey) {
        outdentText(editor);
        return;
    }
    indentText(editor);
}

function handleGlobalKeydown(event: KeyboardEvent, editorRef: RefObject<Editor | null>) {
    if (event.key !== "Tab") {
        return;
    }
    const editor = editorRef.current;
    if (!editor) {
        return;
    }
    if (canIndent(editor)) {
        indentOrOutdent(event, editor);
        return;
    }
    if (!editor.isActive("listItem")) {
        event.preventDefault();
    }
}

function handlePageSelectAll(event: KeyboardEvent, container: HTMLElement | null): boolean {
    if (!container) {
        return false;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "a") {
        return false;
    }
    const { target } = event;
    if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]")) {
        return false;
    }
    const selection = globalThis.getSelection();
    if (!selection) {
        return false;
    }
    event.preventDefault();
    const range = container.ownerDocument.createRange();
    range.selectNodeContents(container);
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
}

function attachKeydownHandler(
    editing: boolean,
    editorRef: RefObject<Editor | null>,
    exitEditing: () => void,
): (() => void) | null {
    if (!editing) {
        return null;
    }
    const onKeyDown = (event: KeyboardEvent) => handleGlobalKeydown(event, editorRef);
    const onEscape = (event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.defaultPrevented && !isSlashMenuOpen()) {
            exitEditing();
        }
    };
    globalThis.addEventListener("keydown", onKeyDown, true);
    globalThis.addEventListener("keydown", onEscape);
    return () => {
        globalThis.removeEventListener("keydown", onKeyDown, true);
        globalThis.removeEventListener("keydown", onEscape);
    };
}
function editLabels(editing: boolean): { label: string; aria: string } {
    if (editing) {
        return { label: "✓", aria: "done editing" };
    }
    return { label: "✏️", aria: "edit page" };
}
function EditButton({ editing, onToggle }: { editing: boolean; onToggle: () => void }): ReactElement {
    const { label, aria } = editLabels(editing);
    return (
        <button className="edit-btn" type="button" onClick={onToggle} aria-label={aria}>
            {label}
        </button>
    );
}
function notFoundNavigate(event: ReactMouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    navigate("home");
}

function NotFound(): ReactElement {
    return (
        <p>
            Page not found.{" "}
            <a href="/" onClick={notFoundNavigate}>
                Back home
            </a>
        </p>
    );
}

function bodyItems(options: BodyOptions): ReactElement[] {
    if (options.notFound) {
        return [<NotFound key="nf" />];
    }
    const { page } = options;
    if (!options.ready || !page) {
        return [];
    }
    return [
        <PageTitleDisplay
            key="title"
            title={options.title}
            slug={options.slug}
            editing={options.editing}
            editorRef={options.editorRef}
        />,
        <PageEditor
            key="editor"
            slug={options.slug}
            doc={page.doc}
            editable={options.editing}
            editorRef={options.editorRef}
            onDocChange={options.onDocChange}
        />,
    ];
}

export default function App(): ReactElement {
    const routeSlug = useSlug();
    const slug = resolveSlug(routeSlug);
    const manifest = useSyncExternalStore(subscribe, getManifest);
    const [page, setPage] = useState<PageState | null>(null);
    const [notFound, setNotFound] = useState(false);
    const [editing, setEditing] = useState(false);
    const editorRef = useRef<Editor | null>(null);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const previousSlug = useRef(slug);

    useEffect(() => {
        previousSlug.current = slug;
        setNotFound(false);
        const state: LoadState = { cancelled: false };
        loadAndApply(slug, state, { setPage, setNotFound });
        return () => {
            state.cancelled = true;
            flushAutoSlug(slug);
            flushDrafts();
        };
    }, [slug]);

    const displaySlug = previewSlug(slug);

    useEffect(() => {
        replaceUrl(displaySlug);
    }, [displaySlug]);

    useEffect(() => {
        document.addEventListener("click", handleSubpageClick);
        document.addEventListener("mousedown", handleSubpageMousedown, true);
        return () => {
            document.removeEventListener("click", handleSubpageClick);
            document.removeEventListener("mousedown", handleSubpageMousedown, true);
        };
    }, []);

    useEffect(() => {
        const detach = attachKeydownHandler(editing, editorRef, () => setEditing(false));
        return () => detach?.();
    }, [editing]);

    useEffect(() => {
        if (editing) {
            return;
        }
        const onKeyDown = (event: KeyboardEvent) => {
            handlePageSelectAll(event, contentRef.current);
        };
        globalThis.addEventListener("keydown", onKeyDown, true);
        return () => globalThis.removeEventListener("keydown", onKeyDown, true);
    }, [editing]);

    const handleDocChange = (doc: JSONContent) => {
        const target = resolveSlug(slug);
        setDoc(target, doc);
        setPage({ slug: target, doc });
    };

    const ready = page?.slug === slug || wasRenamed(page?.slug ?? "", slug);
    const trail = breadcrumbTrail(manifest, slug);
    const title = manifest.find((entry) => entry.slug === slug)?.title ?? "";
    const body = bodyItems({ notFound, ready, page, slug, title, editing, editorRef, onDocChange: handleDocChange });

    return (
        <div className="app">
            <EditButton editing={editing} onToggle={() => setEditing(!editing)} />
            <Breadcrumbs trail={trail} />
            <div className="page-content" ref={contentRef}>
                {body}
            </div>
        </div>
    );
}

export { handlePageSelectAll, handleSubpageMousedown };
