import type { Editor, JSONContent } from "@tiptap/core";
import {
    type MouseEvent as ReactMouseEvent,
    type ReactElement,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { breadcrumbTrail } from "../lib/nav";
import { navigate, replacePageUrl, useSlug } from "../lib/router";
import { clearDraft, flushDrafts, getManifest, hasChanges, loadDoc, pageHref, setDoc, subscribe } from "../lib/store";
import { Breadcrumbs } from "./breadcrumbs";
import { PageEditor } from "./editor/page-editor";
import { attachKeydownHandler } from "./page-keydown";
import { PageTitleDisplay } from "./page-title";

interface PageState {
    slug: string;
    doc: JSONContent | null;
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
async function restoreAll(): Promise<void> {
    await clearDraft();
    globalThis.location.reload();
}
function RestoreButton(): ReactElement {
    return (
        <button className="restore-btn" type="button" onClick={restoreAll} aria-label="restore all pages">
            Restore all pages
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

function usePage(slug: string | null) {
    const [page, setPage] = useState<PageState | null>(null);
    useEffect(() => {
        if (slug === null) {
            return;
        }
        let active = true;
        const read = async () => {
            const doc = await loadDoc(slug);
            if (active) {
                setPage({ slug, doc });
            }
        };
        read();
        return () => {
            active = false;
            flushDrafts();
        };
    }, [slug]);
    return [page, setPage] as const;
}

export default function App(): ReactElement {
    const routeSlug = useSlug();
    const slug = routeSlug ?? "home";
    const manifest = useSyncExternalStore(subscribe, getManifest);
    const changed = useSyncExternalStore(subscribe, hasChanges);
    const [page, setPage] = usePage(routeSlug);
    const [editing, setEditing] = useState(false);
    const editorRef = useRef<Editor | null>(null);

    useEffect(() => {
        document.addEventListener("click", handleSubpageClick);
        document.addEventListener("mousedown", handleSubpageMousedown, true);
        return () => {
            document.removeEventListener("click", handleSubpageClick);
            document.removeEventListener("mousedown", handleSubpageMousedown, true);
        };
    }, []);

    useEffect(() => attachKeydownHandler(editing, editorRef, () => setEditing(false)), [editing]);

    const handleDocChange = (doc: JSONContent) => {
        setDoc(slug, doc);
        setPage({ slug, doc });
    };

    const doc = page?.slug === slug && page.doc;
    const ready = Boolean(doc);
    const href = pageHref(slug);
    useEffect(() => {
        if (ready) {
            replacePageUrl(slug, href);
        }
    }, [ready, slug, href]);

    const trail = breadcrumbTrail(manifest, slug);
    const title = manifest.find((entry) => entry.slug === slug)?.title ?? "";

    return (
        <div className="app">
            <EditButton editing={editing} onToggle={() => setEditing(!editing)} />
            {editing && changed && <RestoreButton />}
            <Breadcrumbs trail={trail} />
            {doc === null && <NotFound />}
            {doc && (
                <div className="page-content">
                    <PageTitleDisplay title={title} slug={slug} editing={editing} editorRef={editorRef} />
                    <PageEditor
                        key={slug}
                        slug={slug}
                        doc={doc}
                        editable={editing}
                        editorRef={editorRef}
                        onDocChange={handleDocChange}
                    />
                </div>
            )}
        </div>
    );
}

export { handleSubpageMousedown };
