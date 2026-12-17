import type { MouseEvent as ReactMouseEvent, ReactElement } from "react";
import { breadcrumbs, type PageEntry } from "../../lib/nav";
import { navigate } from "../../lib/router";
import { pageHref } from "../../lib/store";

interface BreadcrumbsProps {
    pageList: PageEntry[];
    pageId: string;
}

interface CrumbProps {
    entry: PageEntry;
    last: boolean;
}

function crumbNavigate(event: ReactMouseEvent<HTMLAnchorElement>, slug: string) {
    event.preventDefault();
    navigate(slug);
}

function Crumb({ entry, last }: CrumbProps): ReactElement {
    if (last) {
        return <span aria-current="page">{entry.title}</span>;
    }
    return (
        <a href={pageHref(entry.slug)} onClick={(event) => crumbNavigate(event, entry.slug)}>
            {entry.title}
        </a>
    );
}

function breadcrumbItems(entries: PageEntry[]): ReactElement[] {
    return entries.flatMap((entry, index) => {
        const crumb = <Crumb key={entry.slug} entry={entry} last={index === entries.length - 1} />;
        if (index === 0) {
            return [crumb];
        }
        return [
            <span key={`sep-${index}`} className="sep">
                /
            </span>,
            crumb,
        ];
    });
}

function Breadcrumbs({ pageList, pageId }: BreadcrumbsProps): ReactElement {
    return (
        <nav className="breadcrumbs" aria-label="breadcrumbs">
            {breadcrumbItems(breadcrumbs(pageList, pageId))}
        </nav>
    );
}

export { Breadcrumbs };
