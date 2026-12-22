/*
 * Values and pages, for the browser code of every product (compiled into each bundle that uses it).
 */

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
 * (null outside the page editor). Its site configuration decides the settings and the values.
 */
export function pagePath(loc: { pathname: string } = window.location): string | null {
    const m = /^\/(?:editor|mnt\/overlay\/[^?#]*?)\.html(\/content\/[^?#]*?)(?:\.html)?$/.exec(loc.pathname || "");
    return m ? decodeURI(m[1]) : null;
}
