import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
	type RefObject,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { insertBlockAtTop } from "../lib/editor";
import { breadcrumbTrail } from "../lib/nav";
import { navigate, useSlug } from "../lib/router";
import {
	ensureLoaded,
	getDoc,
	getManifest,
	loadDoc,
	setDoc,
	setTitle,
	subscribe,
} from "../lib/store";
import { Divider } from "./blocks/divider";
import { GhostText } from "./blocks/ghost-text";
import { Header } from "./blocks/header";
import { ListItem } from "./blocks/list";
import { Subpage } from "./blocks/subpage";
import { Text } from "./blocks/text";
import { isSlashMenuOpen, registerSlashMenu } from "./slash-menu";

const baseExtensions = [
	StarterKit.configure({
		paragraph: false,
		heading: false,
		listItem: false,
		horizontalRule: false,
	}),
	Text,
	Header,
	ListItem,
	Divider,
	Subpage,
];

type PageState = { slug: string; doc: JSONContent };

function PageEditor({
	slug,
	doc,
	editable,
	onChange,
	editorRef,
}: {
	slug: string;
	doc: JSONContent;
	editable: boolean;
	onChange: (doc: JSONContent) => void;
	editorRef: RefObject<Editor | null>;
}) {
	const editor = useEditor({
		extensions: editable ? [...baseExtensions, GhostText] : baseExtensions,
		content: doc,
		editable,
		onUpdate: ({ editor }) => onChange(editor.getJSON()),
	});

	useEffect(() => {
		registerSlashMenu(editor, slug);
	}, [editor, slug]);

	useEffect(() => {
		editorRef.current = editor;
		return () => {
			editorRef.current = null;
		};
	}, [editor, editorRef]);

	return <EditorContent editor={editor} />;
}

export default function App() {
	const slug = useSlug();
	const manifest = useSyncExternalStore(subscribe, getManifest);
	const [page, setPage] = useState<PageState | null>(null);
	const [notFound, setNotFound] = useState(false);
	const [editing, setEditing] = useState(false);
	const editorRef = useRef<Editor | null>(null);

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
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [editing]);

	const ready = page?.slug === slug;
	const trail = breadcrumbTrail(manifest, slug);
	const title = manifest.find((entry) => entry.slug === slug)?.title ?? "";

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
				<>
					{editing ? (
						<input
							className="page-title"
							value={title}
							placeholder="New page"
							aria-label="Page title"
							onChange={(event) => setTitle(slug, event.target.value)}
							onKeyDown={(event) => {
								if (
									event.key !== "Enter" ||
									event.shiftKey ||
									event.metaKey ||
									event.ctrlKey ||
									event.altKey ||
									event.nativeEvent.isComposing
								)
									return;
								event.preventDefault();
								if (editorRef.current) insertBlockAtTop(editorRef.current);
							}}
						/>
					) : (
						<h1 className="page-title">{title}</h1>
					)}
					<PageEditor
						key={`${slug}:${editing}`}
						slug={slug}
						doc={page.doc}
						editable={editing}
						editorRef={editorRef}
						onChange={(doc) => {
							setDoc(slug, doc);
							setPage({ slug, doc });
						}}
					/>
				</>
			) : null}
		</div>
	);
}
