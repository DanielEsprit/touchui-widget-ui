/** Logs when window.ValueContexts.debug is on (set it before or after the bundle loads). */
export function log(...args: unknown[]): void {
    const api = typeof window !== "undefined" ? (window as any).ValueContexts : null;
    if (api && api.debug && typeof console !== "undefined") {
        console.log("[twu-value-contexts]", ...args);
    }
}
