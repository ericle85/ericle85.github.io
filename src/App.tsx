import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useState, useSyncExternalStore } from "react";
import { breadcrumbTrail } from "./nav";
import { navigate, useSlug } from "./router";
import { createSlashMenuExtension, isSlashMenuOpen } from "./slash-menu";
import {
	ensureLoaded,
	getDoc,
	getManifest,
	loadDoc,
	setDoc,
	subscribe,
} from "./store";
import { Subpage } from "./subpage";

type PageState = { slug: string; doc: JSONContent };

function PageEditor({
	slug,
	doc,
	editable,
	onChange,
}: {
	slug: string;
	doc: JSONContent;
	editable: boolean;
	onChange: (doc: JSONContent) => void;
}) {
	const editor = useEditor({
		extensions: [StarterKit, Subpage],
		content: doc,
		editable,
		onUpdate: ({ editor }) => onChange(editor.getJSON()),
	});

	useEffect(() => {
		editor.registerPlugin(createSlashMenuExtension(editor, slug));
	}, [editor, slug]);

	return <EditorContent editor={editor} />;
}

export default function App() {
	const slug = useSlug();
	const manifest = useSyncExternalStore(subscribe, getManifest);
	const [page, setPage] = useState<PageState | null>(null);
	const [notFound, setNotFound] = useState(false);
	const [editing, setEditing] = useState(false);

	useEffect(() => {
		setEditing(false);
		setNotFound(false);
		let cancelled = false;
		(async () => {
			await ensureLoaded();
			if (cancelled) return;
			let doc = getDoc(slug);
			if (doc === undefined) {
				const found = await loadDoc(slug);
				if (cancelled) return;
				if (!found) {
					setPage(null);
					setNotFound(true);
					return;
				}
				doc = getDoc(slug);
			}
			if (doc && !cancelled) setPage({ slug, doc });
		})();
		return () => {
			cancelled = true;
		};
	}, [slug]);

	useEffect(() => {
		const onClick = (event: MouseEvent) => {
			const anchor = (event.target as HTMLElement).closest("a[data-subpage]");
			if (!anchor) return;
			event.preventDefault();
			const target = anchor.getAttribute("data-subpage");
			if (target) navigate(target);
		};
		document.addEventListener("click", onClick);
		return () => document.removeEventListener("click", onClick);
	}, []);

	useEffect(() => {
		if (!editing) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape" && !isSlashMenuOpen()) setEditing(false);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [editing]);

	const ready = page?.slug === slug;
	const trail = breadcrumbTrail(manifest, slug);

	return (
		<div className="app">
			<button
				className="edit-btn"
				type="button"
				onClick={() => setEditing(!editing)}
				aria-label={editing ? "done editing" : "edit page"}
			>
				{editing ? "✓" : "✏️"}
			</button>
			<nav className="breadcrumbs" aria-label="breadcrumbs">
				{trail.map((entry, index) => (
					<span key={entry.slug}>
						{index > 0 && <span className="sep">/</span>}
						{index === trail.length - 1 ? (
							<span aria-current="page">{entry.title}</span>
						) : (
							<a
								href={`/${entry.slug}`}
								onClick={(event) => {
									event.preventDefault();
									navigate(entry.slug);
								}}
							>
								{entry.title}
							</a>
						)}
					</span>
				))}
			</nav>
			{notFound ? (
				<p>
					Page not found.{" "}
					<a
						href="/"
						onClick={(event) => {
							event.preventDefault();
							navigate("home");
						}}
					>
						Back home
					</a>
				</p>
			) : ready && page ? (
				<PageEditor
					key={`${slug}:${editing}`}
					slug={slug}
					doc={page.doc}
					editable={editing}
					onChange={(doc) => {
						setDoc(slug, doc);
						setPage({ slug, doc });
					}}
				/>
			) : null}
		</div>
	);
}
