import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useState } from "react";
import { breadcrumbTrail, type ManifestEntry } from "./nav";
import { navigate, useSlug } from "./router";

type PageState = { slug: string; doc: JSONContent };

function PageEditor({
	doc,
	editable,
	onChange,
}: {
	doc: JSONContent;
	editable: boolean;
	onChange: (doc: JSONContent) => void;
}) {
	const editor = useEditor({
		extensions: [StarterKit],
		content: doc,
		editable,
		onUpdate: ({ editor }) => onChange(editor.getJSON()),
	});
	return <EditorContent editor={editor} />;
}

export default function App() {
	const slug = useSlug();
	const [manifest, setManifest] = useState<ManifestEntry[]>([]);
	const [page, setPage] = useState<PageState | null>(null);
	const [notFound, setNotFound] = useState(false);
	const [editing, setEditing] = useState(false);

	useEffect(() => {
		fetch("/pages/index.json")
			.then((response) => (response.ok ? response.json() : []))
			.then(setManifest)
			.catch(() => setManifest([]));
	}, []);

	useEffect(() => {
		setEditing(false);
		setNotFound(false);
		let cancelled = false;
		fetch(`/pages/${slug}.json`)
			.then((response) => {
				if (!response.ok) throw new Error(String(response.status));
				return response.json();
			})
			.then((doc: JSONContent) => {
				if (cancelled) return;
				setPage({ slug, doc });
			})
			.catch(() => {
				if (cancelled) return;
				setPage(null);
				setNotFound(true);
			});
		return () => {
			cancelled = true;
		};
	}, [slug]);

	useEffect(() => {
		if (!editing) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setEditing(false);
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
					doc={page.doc}
					editable={editing}
					onChange={(doc) => setPage({ slug, doc })}
				/>
			) : null}
		</div>
	);
}
