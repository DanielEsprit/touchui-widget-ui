/*
 * Value contexts (the twu-value-contexts product) as this one uses them, when they are installed:
 * a theme colour or size may be a reference, ${design:token.color.brand}. Without them everything
 * here works the same, and a setting that holds a reference falls back to its default.
 */
import type { ValueContextsApi } from "../../../../value-contexts/frontend/src/index";

export type { ValueContextsApi };

export function valueContexts(): ValueContextsApi | null {
    const api = typeof window !== "undefined" ? (window as any).ValueContexts : null;
    return api && api.contexts && typeof api.contexts.resolve === "function" ? api : null;
}

/** The same, once the page's scripts have run: the two bundles load in any order. */
export function whenValueContexts(): Promise<ValueContextsApi | null> {
    if (valueContexts() || typeof document === "undefined" || document.readyState !== "loading") {
        return Promise.resolve(valueContexts());
    }
    return new Promise((resolve) => document.addEventListener("DOMContentLoaded", () => resolve(valueContexts()), { once: true }));
}
