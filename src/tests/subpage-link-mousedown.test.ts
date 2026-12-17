import { beforeEach, expect, test } from "bun:test";
import { handleSubpageMousedown } from "../components/page/use-subpage-links";
import { domDocument, installDomGlobals } from "./editor-test-setup";

beforeEach(() => {
    installDomGlobals();
    domDocument.body.innerHTML = "";
});

function mousedown(target: Element, init: MouseEventInit = {}): boolean {
    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true, ...init });
    domDocument.addEventListener("mousedown", handleSubpageMousedown, true);
    target.dispatchEvent(event);
    domDocument.removeEventListener("mousedown", handleSubpageMousedown, true);
    return event.defaultPrevented;
}

function pageLink(): HTMLAnchorElement {
    const link = domDocument.createElement("a");
    link.dataset.subpage = "home";
    domDocument.body.append(link);
    return link;
}

test("a primary mousedown on a page link is prevented", () => {
    const link = pageLink();

    expect(mousedown(link)).toBe(true);
});

test("a primary mousedown inside a page link is prevented", () => {
    const label = domDocument.createElement("span");
    pageLink().append(label);

    expect(mousedown(label)).toBe(true);
});

test("a primary mousedown outside a page link is not prevented", () => {
    const paragraph = domDocument.createElement("p");
    domDocument.body.append(paragraph);

    expect(mousedown(paragraph)).toBe(false);
});

test("a non-primary mousedown on a page link is not prevented", () => {
    const link = pageLink();

    expect(mousedown(link, { button: 2 })).toBe(false);
});
