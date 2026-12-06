/*
 * Value context references: ${namespace:key}, e.g. ${design:token.forms.title.padding}.
 *
 * The syntax is shared with the core bundle (com.touchwidgetui.core.context.ContextReferences):
 * a namespace is a lowercase letter followed by lowercase letters, digits, - and _; a key is
 * anything without whitespace, braces or $.
 */

/** Group 1: the namespace, group 2: the key. Global: use a fresh copy per scan (referencePattern). */
export const REFERENCE_SOURCE = "\\$\\{([a-z][a-z0-9_-]{0,63}):([^{}$\\s]+?)\\}";

export interface ParsedReference {
    /** The reference as written, ${namespace:key}. */
    raw: string;
    namespace: string;
    key: string;
    /** Where it starts in the text. */
    index: number;
}

export function referencePattern(): RegExp {
    return new RegExp(REFERENCE_SOURCE, "g");
}

/** The reference to a key of a namespace. */
export function contextReference(namespace: string, key: string): string {
    return "${" + namespace + ":" + key + "}";
}

/** True when the whole text (spaces around it aside) is one reference. */
export function isContextReference(value: unknown): value is string {
    return typeof value === "string" && new RegExp("^\\s*" + REFERENCE_SOURCE + "\\s*$").test(value);
}

/** The references in a text, in order. */
export function parseReferences(text: string | null | undefined): ParsedReference[] {
    const out: ParsedReference[] = [];
    const re = referencePattern();
    let m: RegExpExecArray | null;
    while ((m = re.exec(text || ""))) {
        out.push({ raw: m[0], namespace: m[1], key: m[2], index: m.index });
    }
    return out;
}

/** The text with each reference that has a value replaced by it (values: by reference as written). */
export function replaceReferences(text: string, values: Record<string, string>): string {
    return String(text).replace(referencePattern(), (raw) => (Object.prototype.hasOwnProperty.call(values, raw) ? values[raw] : raw));
}
