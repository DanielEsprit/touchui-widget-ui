/*
 * The last copies, kept in this browser for every page of this site. The system clipboard gets the same copy as text, which is how it
 * reaches an AEM on another domain: that page cannot read this site's storage, but it can take a paste.
 */
import { toClipboard } from "./common";
import type { Copy, Field } from "./model";

const KEY = "twu-content-projects.copies";
const MARKER = "copy";
const MAX = 10;

export type Copied = Copy & { at: string };

export function copies(): Copied[] {
    try {
        const list = JSON.parse(localStorage.getItem(KEY) || "[]");
        return Array.isArray(list) ? list.filter(isCopy) : [];
    } catch {
        return [];
    }
}

function store(list: Copied[]): void {
    try {
        localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
    } catch { /* full, or not allowed: the clipboard has it */ }
}

export function remember(copy: Copy): void {
    store([{ ...copy, at: new Date().toISOString() }, ...copies()]);
}

export function forget(index: number): void {
    store(copies().filter((_, i) => i !== index));
}

/** Keep a copy, and put it on the clipboard. False when only this browser has it. */
export function keep(copy: Copy): Promise<boolean> {
    remember(copy);
    return toClipboard(JSON.stringify({ touchUiPlus: MARKER, version: 1, ...copy }));
}

const VALUE = "twu-content-projects.value";

/** The single value that was copied last. The clipboard has its text; this keeps what it was. */
export function rememberValue(field: Field): void {
    try {
        localStorage.setItem(VALUE, JSON.stringify({ field, at: new Date().toISOString() }));
    } catch { /* full, or not allowed */ }
}

export function copiedValue(): { field: Field; at: string } | null {
    try {
        const found = JSON.parse(localStorage.getItem(VALUE) || "null");
        return found && found.field && found.field.values ? found : null;
    } catch {
        return null;
    }
}

function isCopy(c: any): c is Copied {
    return !!c && typeof c.type === "string" && typeof c.path === "string" && Array.isArray(c.fields) && c.fields.length > 0 &&
        c.fields.every((f: any) => f && typeof f.name === "string" && f.values && typeof f.values === "object");
}

/** The copy in a pasted text, or null when it is something else. */
export function parseCopy(text: string): Copy | null {
    let json: any;
    try {
        json = JSON.parse(text.trim());
    } catch {
        return null;
    }
    if (!json || json.touchUiPlus !== MARKER || !isCopy(json)) {
        return null;
    }
    const { type, title, path, pageTitle, origin } = json as Copy;
    return {
        type, path, title: String(title || type), pageTitle: String(pageTitle || ""), origin: String(origin || ""),
        fields: json.fields.map((f: any) => ({ name: f.name, label: String(f.label || f.name), values: f.values }))
    };
}
