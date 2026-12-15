import type { MouseEvent as ReactMouseEvent, ReactElement } from "react";
import type { ManifestEntry } from "../lib/nav";
import { navigate } from "../lib/router";

interface BreadcrumbsProps {
    trail: ManifestEntry[];
    slug: string;
}

interface CrumbCtx {
    trail: ManifestEntry[];
    slug: string;
}

function navProps() {
    return { className: "breadcrumbs", "aria-label": "breadcrumbs" };
}

function sepProps(index: number) {
    return { key: `sep-${index}`, className: "sep" };
}

function currentCrumbProps(entry: ManifestEntry) {
    return { key: entry.slug, "aria-current": "page" as const };
}

function crumbNavigate(event: ReactMouseEvent<HTMLAnchorElement>, slug: string) {
    event.preventDefault();
    navigate(slug);
}

function linkCrumbProps(entry: ManifestEntry, slug: string) {
    return {
        key: entry.slug,
        href: `/${entry.slug}`,
        onClick: (event: ReactMouseEvent<HTMLAnchorElement>) => crumbNavigate(event, slug),
    };
}

function crumbElement(entry: ManifestEntry, isLast: boolean, slug: string): ReactElement {
    if (isLast) {
        return <span {...currentCrumbProps(entry)}>{entry.title}</span>;
    }
    return <a {...linkCrumbProps(entry, slug)}>{entry.title}</a>;
}

function crumbSlice(entry: ManifestEntry, index: number, ctx: CrumbCtx): ReactElement[] {
    const crumb = crumbElement(entry, index === ctx.trail.length - 1, ctx.slug);
    if (index === 0) {
        return [crumb];
    }
    return [<span {...sepProps(index)}>/</span>, crumb];
}

function crumbItems(trail: ManifestEntry[], slug: string): ReactElement[] {
    return trail.flatMap((entry, index) => crumbSlice(entry, index, { trail, slug }));
}

function Breadcrumbs({ trail, slug }: BreadcrumbsProps): ReactElement {
    return <nav {...navProps()}>{crumbItems(trail, slug)}</nav>;
}

export { Breadcrumbs };
