/*
 * Design tokens in the browser.
 *
 * Content stores a reference, ${design:token.forms.title.padding}; the server replaces it with
 * the token's value when the page (or its model.json) is rendered (core bundle,
 * ContextValueFilter; design tokens are the "design" value context, see core/references.ts and
 * docs/value-contexts.md for references in general). Dialogs and the settings console keep the reference and show what it
 * stands for. Which tokens a page has: its site's library and version, chosen in the
 * Configuration Browser (GET /bin/touch-widget-ui/design-tokens.json?path=<page>).
 */
import { log } from "./namespace";

export const TOKENS_URL = "/bin/touch-widget-ui/design-tokens.json";

/** ${design:token.a.b.c} - group 1 is the token's path. Global: use a fresh copy per scan. */
export const REFERENCE_SOURCE = "\\$\\{design:token\\.([^{}$\\s]+?)\\}";

export function referencePattern(): RegExp {
    return new RegExp(REFERENCE_SOURCE, "g");
}

export function reference(path: string): string {
    return "${design:token." + path + "}";
}

/** True when the whole text is one reference. */
export function isReference(value: unknown): value is string {
    return typeof value === "string" && new RegExp("^\\s*" + REFERENCE_SOURCE + "\\s*$").test(value);
}

/** The token paths a text refers to. */
export function referencesIn(text: string): string[] {
    const out: string[] = [];
    const re = referencePattern();
    let m: RegExpExecArray | null;
    while ((m = re.exec(text || ""))) {
        out.push(m[1]);
    }
    return out;
}

export interface Token {
    path: string;
    type: string;
    value: string;
    raw: string;
    alias?: string | null;
    description: string;
    reference: string;
}

export interface TokenSet {
    conf?: string | null;
    library?: string | null;
    libraryTitle?: string;
    requestedVersion?: string | null;
    version?: { name: string; title: string; number: number };
    items: Token[];
}

/** The text with every reference to a known token replaced by its value (unknown ones stay). */
export function resolveText(text: string, tokens: Record<string, string> | Map<string, string>): string {
    const get = (path: string) => tokens instanceof Map ? tokens.get(path) : tokens[path];
    return String(text).replace(referencePattern(), (whole, path) => {
        const value = get(path);
        return value === undefined ? whole : value;
    });
}

/** path -> value */
export function valueMap(set: TokenSet | null | undefined): Record<string, string> {
    const out: Record<string, string> = {};
    (set && set.items || []).forEach((t) => { out[t.path] = t.value; });
    return out;
}

const cache: Record<string, Promise<TokenSet>> = {};

/** The tokens of a page (path under /content) or a configuration (/conf/...); cached per page load. */
export function loadTokens(pathOrConf: string, force?: boolean): Promise<TokenSet> {
    const key = pathOrConf || "";
    if (!force && key in cache) {
        return cache[key];
    }
    const param = key.indexOf("/conf/") === 0 ? "conf" : "path";
    const promise = fetch(TOKENS_URL + "?" + param + "=" + encodeURIComponent(key), {
        credentials: "same-origin",
        headers: { Accept: "application/json" }
    }).then((res) => {
        if (!res.ok) {
            throw new Error("HTTP " + res.status);
        }
        return res.json() as Promise<TokenSet>;
    }).catch((err) => {
        log("Design tokens not loaded for " + key, err);
        delete cache[key];
        return { items: [] } as TokenSet;
    });
    cache[key] = promise;
    return promise;
}

/** Forget loaded tokens (after a library or a site changed). */
export function clearTokens(): void {
    Object.keys(cache).forEach((k) => delete cache[k]);
}

/** A colour a swatch can show (hex, rgb(), hsl(), and the CSS colour functions tokens produce). */
export function isColorValue(value: string, type?: string): boolean {
    const v = String(value || "").trim();
    return type === "color" || /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) ||
        /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(v);
}

/** A length in pixels: "12px", "12", "0.75rem" (16px root); null for anything else. */
export function toPixels(value: unknown): number | null {
    if (typeof value === "number") {
        return isFinite(value) ? value : null;
    }
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*(px|rem|em)?\s*$/i.exec(String(value === undefined || value === null ? "" : value));
    if (!m) {
        return null;
    }
    const n = parseFloat(m[1]);
    return /r?em/i.test(m[2] || "") ? n * 16 : n;
}

/**
 * The content page being edited: /editor.html/content/site/en/page.html -> /content/site/en/page
 * (null outside the page editor). Its site configuration decides the settings and the tokens.
 */
export function pagePath(loc: { pathname: string } = window.location): string | null {
    const m = /^\/(?:editor|mnt\/overlay\/[^?#]*?)\.html(\/content\/[^?#]*?)(?:\.html)?$/.exec(loc.pathname || "");
    return m ? decodeURI(m[1]) : null;
}
