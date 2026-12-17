import type { MouseEvent as ReactMouseEvent, ReactElement } from "react";
import { navigate } from "../../lib/router";

function goHome(event: ReactMouseEvent<HTMLAnchorElement>): void {
    event.preventDefault();
    navigate("home");
}

function NotFound(): ReactElement {
    const linkProps = { href: "/", onClick: goHome };
    const homeLink = <a {...linkProps}>Back home</a>;
    const content = ["Page not found. ", homeLink];

    return <p>{content}</p>;
}

export { NotFound };
