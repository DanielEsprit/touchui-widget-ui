import { vi } from "vitest";

export type Route = (url: string) => { status?: number; body: unknown } | undefined;

/**
 * Replace fetch with a router. Unmatched URLs answer 404 and are recorded, so tests can check
 * which requests were made.
 */
export function mockFetch(route: Route = () => undefined) {
    const calls: string[] = [];
    const fn = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        const hit = route(url) || { status: 404, body: "" };
        const status = hit.status || 200;
        const text = typeof hit.body === "string" ? hit.body : JSON.stringify(hit.body);
        return {
            status,
            ok: status >= 200 && status < 300,
            json: async () => JSON.parse(text),
            text: async () => text
        } as Response;
    });
    vi.stubGlobal("fetch", fn);
    return { fn, calls };
}

/** Parse dialog HTML the way the editor does and return the document. */
export function parse(html: string): Document {
    return new DOMParser().parseFromString(html, "text/html");
}

/** Distinct submitted property names (no Sling @hints, no charset). */
export function fieldNames(doc: Document | DocumentFragment | Element): string[] {
    const names = new Set<string>();
    doc.querySelectorAll("[name]").forEach((el) => {
        const name = el.getAttribute("name") || "";
        if (name && name.indexOf("@") < 0 && name !== "_charset_") {
            names.add(name);
        }
    });
    return Array.from(names).sort();
}
