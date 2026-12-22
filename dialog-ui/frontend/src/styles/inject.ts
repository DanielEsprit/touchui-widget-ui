/*
 * The compiled stylesheet ships inside the JS bundle (?inline) and is added to the page once,
 * so a single file is all there is to deploy.
 */
import css from "./index.css?inline";

const STYLE_ID = "touch-widget-ui-styles";

export function injectStyles(doc: Document = document): HTMLStyleElement {
    const existing = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (existing) {
        return existing;
    }
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = css;
    (doc.head || doc.documentElement).appendChild(style);
    return style;
}

export { css as stylesheet };
