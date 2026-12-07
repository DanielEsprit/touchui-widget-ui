/*
 * Value context references, e.g. ${design:token.forms.title.padding}:
 *
 *     ${namespace:key}                            the value
 *     ${namespace:key|transform}                  the value, transformed
 *     ${namespace:key|transform:argument|other}   transforms run left to right
 *
 *     ${page:lastModified|date:d MMM yyyy}        6 Dec 2026
 *
 * The syntax is shared with the core bundle (com.touchwidgetui.core.context.ContextReferences):
 * a namespace is a lowercase letter followed by lowercase letters, digits, - and _; a key is
 * anything without whitespace, braces, $ or |; a transform's name is a lowercase letter followed
 * by letters, digits, - and _, and its argument is everything after the ':' up to the next | or }
 * (no braces or $). Transforms run on the server (built-in ones: date, upper, lower, capitalize,
 * trim, default, truncate, prefix, suffix; more can be registered as OSGi services).
 */

/** Group 1: the namespace, group 2: the key, group 3: the transforms. Global: use a fresh copy per scan. */
export const REFERENCE_SOURCE = "\\$\\{([a-z][a-z0-9_-]{0,63}):([^{}$\\s|]+)((?:\\|[a-z][a-zA-Z0-9_-]{0,63}(?::[^{}$|]*)?)*)\\}";

const TRANSFORM_SOURCE = "\\|([a-z][a-zA-Z0-9_-]{0,63})(?::([^{}$|]*))?";

export interface TransformStep {
    name: string;
    /** null: none */
    argument: string | null;
}

export interface ParsedReference {
    /** The reference as written, ${namespace:key|...}. */
    raw: string;
    namespace: string;
    key: string;
    transforms: TransformStep[];
    /** Without its transforms: ${namespace:key}. */
    base: string;
    /** Where it starts in the text. */
    index: number;
}

export function referencePattern(): RegExp {
    return new RegExp(REFERENCE_SOURCE, "g");
}

/** The transforms of a chain written as text, "|date:d MMM yyyy|upper". */
export function parseTransforms(chain: string | null | undefined): TransformStep[] {
    const out: TransformStep[] = [];
    const re = new RegExp(TRANSFORM_SOURCE, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(chain || ""))) {
        out.push({ name: m[1], argument: m[2] === undefined ? null : m[2] });
    }
    return out;
}

/** True when a whole text is a chain of transforms ("" counts: none). */
export function isTransformChain(chain: string): boolean {
    return new RegExp("^(?:" + TRANSFORM_SOURCE + ")*$").test(chain);
}

/** A chain as text: "|date:d MMM yyyy|upper". */
export function transformText(transforms: TransformStep[]): string {
    return transforms.map((t) => "|" + t.name + (t.argument === null || t.argument === undefined ? "" : ":" + t.argument)).join("");
}

/** The reference to a key of a namespace, with transforms. */
export function contextReference(namespace: string, key: string, transforms: TransformStep[] = []): string {
    return "${" + namespace + ":" + key + transformText(transforms) + "}";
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
        out.push({ raw: m[0], namespace: m[1], key: m[2], transforms: parseTransforms(m[3]), base: "${" + m[1] + ":" + m[2] + "}", index: m.index });
    }
    return out;
}

/** A reference without its transforms (the text itself when it is not a reference). */
export function baseReference(reference: string): string {
    const r = parseReferences(reference)[0];
    return r ? r.base : reference;
}

/** The text with each reference that has a value replaced by it (values: by reference as written). */
export function replaceReferences(text: string, values: Record<string, string>): string {
    return String(text).replace(referencePattern(), (raw) => (Object.prototype.hasOwnProperty.call(values, raw) ? values[raw] : raw));
}
