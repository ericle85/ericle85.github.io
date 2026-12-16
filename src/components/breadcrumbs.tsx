import type { MouseEvent as ReactMouseEvent, ReactElement } from "react";
import type { ManifestEntry } from "../lib/nav";
import { navigate } from "../lib/router";

interface BreadcrumbsProps {
    trail: ManifestEntry[];
    slug: string;
}

interface CrumbProps {
    entry: ManifestEntry;
    last: boolean;
    slug: string;
}

function crumbNavigate(event: ReactMouseEvent<HTMLAnchorElement>, slug: string) {
    event.preventDefault();
    navigate(slug);
}

function Crumb({ entry, last, slug }: CrumbProps): ReactElement {
    if (last) {
        return <span aria-current="page">{entry.title}</span>;
    }
    return (
        <a href={`/${entry.slug}`} onClick={(event) => crumbNavigate(event, slug)}>
            {entry.title}
        </a>
    );
}

function breadcrumbItems(trail: ManifestEntry[], slug: string): ReactElement[] {
    return trail.flatMap((entry, index) => {
        const crumb = <Crumb key={entry.slug} entry={entry} last={index === trail.length - 1} slug={slug} />;
        if (index === 0) {
            return [crumb];
        }
        return [<span key={`sep-${index}`} className="sep">/</span>, crumb];
    });
}

function Breadcrumbs({ trail, slug }: BreadcrumbsProps): ReactElement {
    return (
        <nav className="breadcrumbs" aria-label="breadcrumbs">
            {breadcrumbItems(trail, slug)}
        </nav>
    );
}

export { Breadcrumbs };
