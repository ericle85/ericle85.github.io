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
    const onClick = (event: ReactMouseEvent<HTMLAnchorElement>) => crumbNavigate(event, entry.slug);
    const linkProps = { href: pageHref(entry.slug), onClick };
    return <a {...linkProps}>{entry.title}</a>;
}

function crumbItem(entries: PageEntry[], entry: PageEntry, index: number): ReactElement[] {
    const crumb = <Crumb key={entry.slug} entry={entry} last={index === entries.length - 1} />;
    if (index === 0) {
        return [crumb];
    }
    const separatorProps = { key: `sep-${index}`, className: "sep" };
    const separator = <span {...separatorProps}>{"/"}</span>;
    return [separator, crumb];
}

function breadcrumbItems(entries: PageEntry[]): ReactElement[] {
    return entries.flatMap((entry, index) => crumbItem(entries, entry, index));
}

function Breadcrumbs({ pageList, pageId }: BreadcrumbsProps): ReactElement {
    const items = breadcrumbItems(breadcrumbs(pageList, pageId));
    const navProps = { className: "breadcrumbs", "aria-label": "breadcrumbs" };

    return <nav {...navProps}>{items}</nav>;
}

export { Breadcrumbs };
