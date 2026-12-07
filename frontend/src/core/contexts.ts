/*
 * The value contexts the core bundle offers (GET /bin/touch-widget-ui/context.json): what the
 * "Insert value from context" menu lists, and the values behind references for the fields that
 * hold them. Contexts are OSGi services (com.touchwidgetui.core.context.ValueContext); see
 * docs/value-contexts.md.
 */
import { log } from "./namespace";

export const CONTEXT_URL = "/bin/touch-widget-ui/context.json";

export interface ServerContext {
    namespace: string;
    title: string;
    icon: string;
    description: string;
    /** Only when asked for a path: whether the context may have values for it. */
    active?: boolean;
}

/** A transform the server has (the date of ${page:lastModified|date:d MMM yyyy}). */
export interface ServerTransform {
    name: string;
    title: string;
    /** What its argument is ("" when it takes none). */
    argument: string;
    description: string;
}

export interface ServerItem {
    key: string;
    reference: string;
    value: string;
    label: string;
    type: string;
    description: string;
    group: string;
}

export interface ServerListing {
    namespace: string;
    title: string;
    source: string;
    empty: string;
    items: ServerItem[];
}

function getJson<T>(url: string): Promise<T> {
    return fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } }).then((res) => {
        if (!res.ok) {
            throw new Error("HTTP " + res.status);
        }
        return res.json() as Promise<T>;
    });
}

interface ContextList {
    contexts: ServerContext[];
    transforms?: ServerTransform[];
}

const lists: Record<string, Promise<ContextList>> = {};
const listings: Record<string, Promise<ServerListing>> = {};
/** path -> reference -> value (null: none) */
const values: Record<string, Record<string, string | null>> = {};

function loadList(path?: string | null): Promise<ContextList> {
    const key = path || "";
    if (!(key in lists)) {
        lists[key] = getJson<ContextList>(CONTEXT_URL + (key ? "?path=" + encodeURIComponent(key) : ""))
            .catch((err) => {
                log("Value contexts not loaded", err);
                delete lists[key];
                return { contexts: [] } as ContextList;
            });
    }
    return lists[key];
}

/** The contexts there are (with path: and whether each is active for it). Cached per page load. */
export function listContexts(path?: string | null): Promise<ServerContext[]> {
    return loadList(path).then((l) => l.contexts || []);
}

/** The transforms there are (built-in ones first). */
export function listTransforms(path?: string | null): Promise<ServerTransform[]> {
    return loadList(path).then((l) => l.transforms || []);
}

/** What a context offers for a piece of content. */
export function loadListing(namespace: string, path: string | null): Promise<ServerListing> {
    const key = namespace + "\n" + (path || "");
    if (!(key in listings)) {
        listings[key] = getJson<ServerListing>(CONTEXT_URL + "?namespace=" + encodeURIComponent(namespace) +
            (path ? "&path=" + encodeURIComponent(path) : "")).catch((err) => {
            delete listings[key];
            throw err;
        });
    }
    return listings[key];
}

/** The values of references for a piece of content (references without a value are left out). */
export function resolveValues(path: string | null, refs: string[]): Promise<Record<string, string>> {
    const key = path || "";
    const known = values[key] = values[key] || {};
    const missing = refs.filter((r, i) => refs.indexOf(r) === i && !(r in known));
    const done = (): Record<string, string> => {
        const out: Record<string, string> = {};
        refs.forEach((r) => {
            const v = known[r];
            if (typeof v === "string") {
                out[r] = v;
            }
        });
        return out;
    };
    if (!missing.length || !key) {
        return Promise.resolve(done());
    }
    const query = "?path=" + encodeURIComponent(key) + missing.map((r) => "&ref=" + encodeURIComponent(r)).join("");
    return getJson<{ values: Record<string, string> }>(CONTEXT_URL + query).then((r) => {
        missing.forEach((ref) => {
            known[ref] = r.values && typeof r.values[ref] === "string" ? r.values[ref] : null;
        });
        return done();
    }, (err) => {
        log("Context values not loaded for " + key, err);
        return done();
    });
}

/** Forget everything loaded (after values changed). */
export function clearContexts(): void {
    [lists, listings, values].forEach((cache: Record<string, unknown>) => Object.keys(cache).forEach((k) => delete cache[k]));
}
