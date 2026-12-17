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
    isCurrent: boolean;
}

function crumbNavigate(event: ReactMouseEvent<HTMLAnchorElement>, slug: string): void {
    event.preventDefault();
    navigate(slug);
}

function Crumb({ entry, isCurrent }: CrumbProps): ReactElement {
    if (isCurrent) {
        return <span aria-current="page">{entry.title}</span>;
    }
    const onClick = (event: ReactMouseEvent<HTMLAnchorElement>) => crumbNavigate(event, entry.slug);
    const linkProps = { href: pageHref(entry.slug), onClick };
    return <a {...linkProps}>{entry.title}</a>;
}

function crumbItem(entry: PageEntry, index: number, isCurrent: boolean): ReactElement[] {
    const crumb = <Crumb key={entry.slug} entry={entry} isCurrent={isCurrent} />;
    if (index === 0) {
        return [crumb];
    }
    const separatorProps = { key: `sep-${index}`, className: "sep" };
    const separator = <span {...separatorProps}>{"/"}</span>;
    return [separator, crumb];
}

function Breadcrumbs({ pageList, pageId }: BreadcrumbsProps): ReactElement {
    const entries = breadcrumbs(pageList, pageId);
    const items = entries.flatMap((entry, index) => crumbItem(entry, index, index === entries.length - 1));
    const navProps = { className: "breadcrumbs", "aria-label": "breadcrumbs" };

    return <nav {...navProps}>{items}</nav>;
}

export { Breadcrumbs };
