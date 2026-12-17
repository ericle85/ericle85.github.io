import type { Browser } from "../browser";

interface Page {
    title: string;
    blocks: string[];
}

interface State {
    home: Page;
    child: Page;
    linkLabel: string;
    route: string;
    editing: boolean;
    menu: string[];
    active: { "#bigint": string };
    op: string;
    arg: string;
    selected?: string[];
}

interface Trace {
    states: { s: State }[];
}

interface Point {
    x: number;
    y: number;
}

interface PerformContext {
    browser: Browser;
    url: string;
    state: State;
    before: State | null;
}

interface ReplayRun {
    browser: Browser;
    url: string;
    path: string;
    states: State[];
    childSlug: string;
    pauseMs: number;
}

interface ReplaySession {
    browser: Browser;
    url: string;
    selected: string[];
    pauseMs: number;
}

interface Session {
    url: string;
    selected: string[];
    video: string | null;
    count: number;
}

interface BrowserSession extends Session {
    browser: Browser;
}

interface Recording {
    browser: Browser;
    video: string;
    url: string;
    selected: string[];
}

export {
    type BrowserSession,
    type Page,
    type PerformContext,
    type Point,
    type Recording,
    type ReplayRun,
    type ReplaySession,
    type Session,
    type State,
    type Trace,
};
