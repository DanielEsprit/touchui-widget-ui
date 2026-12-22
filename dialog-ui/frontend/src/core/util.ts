/*
 * Shared helpers for building markup and reading JSON nodes.
 */
import type { AttrMap, DialogNode } from "./types";

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };

/** Error with a machine-readable code (e.g. TOO_DEEP for an .infinity.json that is too large). */
export class FetchError extends Error {
    constructor(message: string, readonly status: number, readonly code?: string) {
        super(message);
        this.name = "FetchError";
    }
}

/** Escape text for element content or attribute values. */
function esc(value: unknown): string {
    if (value === undefined || value === null) {
        return "";
    }
    return String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/**
 * Build an attribute string. true -> attr="", false/null/undefined -> omitted,
 * arrays are joined with a space (handy for class lists). Leading space included when non-empty.
 */
function attrs(map?: AttrMap): string {
    let out = "";
    Object.keys(map || {}).forEach((key) => {
        let v = map![key];
        if (v === undefined || v === null || v === false) {
            return;
        }
        if (Array.isArray(v)) {
            v = v.filter((x) => x !== undefined && x !== null && x !== "" && x !== false).join(" ");
            if (!v) {
                return;
            }
        }
        out += " " + key + "=\"" + (v === true ? "" : esc(v)) + "\"";
    });
    return out;
}

/** Random id in the same shape Granite uses for label/description ids. */
function uid(): string {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
    });
}

/** Translate an authored string with the Granite client-side dictionary when it is available. */
function t<T>(text: T): T {
    if (text === undefined || text === null || (text as unknown) === "") {
        return text;
    }
    const I18n = (window as any).Granite && (window as any).Granite.I18n;
    if (I18n) {
        try {
            return I18n.getVar ? I18n.getVar(text) : I18n.get(text, [], undefined);
        } catch (e) {
            return text;
        }
    }
    return text;
}

/** True when the JSON value is a child node rather than a property. */
function isNode(value: unknown): value is DialogNode {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Child nodes of a JSON node, in repository order. */
function children(node: unknown): DialogNode[] {
    if (!isNode(node)) {
        return [];
    }
    return Object.keys(node).filter((k) => isNode(node[k])).map((k) => node[k] as DialogNode);
}

/**
 * Walk a JSON tree once and record each node's name and repository path on non-enumerable
 * properties (__name, __path) so renderers can build server URLs. A node carrying "twu:path"
 * (an include the resolver inlined) keeps its real repository path.
 */
function annotate<T>(node: T, path: string, name: string): T {
    if (!isNode(node)) {
        return node;
    }
    const own = typeof node["twu:path"] === "string" ? node["twu:path"] as string : path;
    Object.defineProperty(node, "__path", { value: own, enumerable: false, configurable: true });
    Object.defineProperty(node, "__name", { value: name, enumerable: false, configurable: true });
    Object.keys(node).forEach((k) => {
        if (isNode(node[k])) {
            annotate(node[k], own + "/" + k, k);
        }
    });
    return node;
}

/** Coerce a JCR boolean that may arrive as true/"true". */
function bool(value: unknown, fallback?: boolean): boolean {
    if (value === undefined || value === null || value === "") {
        return !!fallback;
    }
    return value === true || String(value).toLowerCase() === "true";
}

/** Field name to a list of path segments: "./image/fileName" -> ["image", "fileName"]. */
function nameSegments(name: unknown): string[] {
    return String(name || "").replace(/^\.\//, "").split("/").filter((s) => s && s !== ".");
}

/** Read a field's stored value from a content JSON scope, following "./a/b" paths. */
function getByName(data: unknown, name: unknown): any {
    const segs = nameSegments(name);
    let cur: any = data;
    for (const seg of segs) {
        if (cur === undefined || cur === null || typeof cur !== "object") {
            return undefined;
        }
        cur = cur[seg];
    }
    return cur;
}

/** A content scope holding a single value at a field name; used to render multifield items. */
function scopeFor(name: unknown, value: unknown): Record<string, any> {
    const segs = nameSegments(name);
    const root: Record<string, any> = {};
    let cur = root;
    segs.forEach((s, i) => {
        if (i === segs.length - 1) {
            cur[s] = value;
        } else {
            cur = cur[s] = {};
        }
    });
    return root;
}

/** Normalise a value to an array of strings. */
function toArray(value: unknown): string[] {
    if (value === undefined || value === null) {
        return [];
    }
    return (Array.isArray(value) ? value : [value]).map(String);
}

/** First value of a possibly multi-valued property, as a string. */
function first(value: unknown): string | undefined {
    if (Array.isArray(value)) {
        value = value[0];
    }
    return value === undefined || value === null ? undefined : String(value);
}

/**
 * Sling's JSON writer emits dates as "Thu Dec 03 2026 00:00:00 GMT+0000".
 * Coral datepickers expect ISO 8601, which is what the server-side renderer outputs.
 */
function toIsoDate(value: unknown): string | undefined {
    const v = first(value);
    if (!v || /^\d{4}-\d{2}-\d{2}T/.test(v)) {
        return v;
    }
    const d = new Date(v);
    return isNaN(d.getTime()) ? v : d.toISOString();
}

/** Encode a value for a URL query parameter the way Granite does (lower-case hex). */
function encodeParam(value: unknown): string {
    return encodeURIComponent(String(value || "")).replace(/%[0-9A-F]{2}/g, (m) => m.toLowerCase());
}

/** Path of the page that owns a content resource path. */
function pagePath(contentPath: string): string {
    const m = /^(.*?)\/(jcr:content|_jcr_content)(\/|$)/.exec(contentPath || "");
    return m ? m[1] : contentPath;
}

/** Repository path to the URL form Sling accepts everywhere (jcr:content -> _jcr_content). */
function toUrlPath(path: unknown): string {
    return String(path || "")
        .replace(/\/jcr:content(\/|$)/g, "/_jcr_content$1")
        .replace(/\/cq:dialog(\/|\.|$)/g, "/_cq_dialog$1");
}

/** URL path back to repository form (_jcr_content -> jcr:content, _cq_dialog -> cq:dialog). */
function toRepoPath(path: unknown): string {
    return String(path || "")
        .replace(/\/_jcr_content(\/|$)/g, "/jcr:content$1")
        .replace(/\/_cq_([a-z_]+)(\/|$)/gi, "/cq:$1$2");
}

/** GET JSON with the author's session; resolves to null on 404. */
async function fetchJson<T = any>(url: string): Promise<T | null> {
    const res = await fetch(url, { credentials: "same-origin", headers: { "Accept": "application/json" } });
    if (res.status === 404) {
        return null;
    }
    if (res.status === 300) {
        throw new FetchError("Too many nodes for .infinity.json: " + url, 300, "TOO_DEEP");
    }
    if (!res.ok) {
        throw new FetchError("HTTP " + res.status + " for " + url, res.status);
    }
    return res.json();
}

/** GET text with the author's session. */
async function fetchText(url: string): Promise<string> {
    const res = await fetch(url, { credentials: "same-origin" });
    if (!res.ok) {
        throw new FetchError("HTTP " + res.status + " for " + url, res.status);
    }
    return res.text();
}

/** Await an array of (string | Promise<string>) and join. */
async function join(parts: Array<string | Promise<string>>): Promise<string> {
    return (await Promise.all(parts)).join("");
}

export const util = {
    esc, attrs, uid, t, isNode, children, annotate, bool, nameSegments, getByName, scopeFor,
    toArray, first, toIsoDate, encodeParam, pagePath, toUrlPath, toRepoPath, fetchJson, fetchText, join
};
