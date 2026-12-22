/*
 * touch-widget-ui
 *
 * Renders AEM Granite UI (Coral 3) component dialogs in the browser from JSON:
 *   1. the dialog structure:  <dialog>.twu.json<content>   (resolved on the server; see the core bundle)
 *                             or <dialog>.infinity.json     (when the resolver is not installed)
 *   2. the authored content:  <content>.infinity.json
 *
 * The markup produced matches what Granite renders on the server, so the editor's own
 * dialog code (submit, validation, multifield, RTE, pickers, show/hide) keeps working.
 *
 * Every dialog element is rendered by its own function in src/widgets, registered against
 * the sling:resourceType it handles. Add or override one from a project clientlib:
 *
 *   TouchWidgetUI.register("my/app/components/form/myfield", async (node, ctx) =>
 *       ctx.field(node).wrap("<input ...>"));
 */
import type { WidgetFn } from "./types";

export interface Config {
    /** Keep parsed dialog structures in memory so reopening a dialog only fetches content. */
    cacheDialogs: boolean;
    /**
     * How the dialog structure is loaded:
     *   "server" - <dialog>.twu.json<content>: render conditions, datasources and includes are
     *              resolved by the servlet in the touch-widget-ui core bundle. Falls back to
     *              "none" when the servlet is not installed.
     *   "none"   - <dialog>.infinity.json, everything is resolved in the browser.
     */
    resolver: "server" | "none";
    /**
     * A node whose resourceType has no renderer (or that uses a datasource):
     *   "server" - render just that field on the server and apply values client-side
     *   "skip"   - leave it out and log a warning
     */
    unsupported: "server" | "skip";
    /**
     * A render condition the browser cannot evaluate (policy checks, EL expressions, custom types):
     *   "server" - render the whole dialog on the server instead (correct, slower)
     *   "render" - assume it passes and render the field anyway (fast, may show hidden fields)
     */
    unresolvedConditions: "server" | "render";
    /**
     * Clientlib categories the page editor already loads: extraClientlibs and their dependencies
     * skip them. (A folder whose script is already on the page is skipped as well.)
     */
    preloadedClientlibs: string[];
    /** Log render timing and fallbacks to the console. */
    debug: boolean;
    /** Visual theme. Adds "twu-theme-<theme>" to the dialog; "none" keeps plain Coral styling. */
    theme: string;
    /** Render the dialog's top-level tabs as a vertical navigation list (cards theme). */
    navTabs: boolean;
    /** Property search box in the dialog header. */
    search: boolean;
    /** Resize grip in the bottom-right corner of floating dialogs. */
    resizable: boolean;
    /** Inject the bundled stylesheet into the page (turn off to ship your own). */
    injectStyles: boolean;
    /**
     * The settings of the site's dialog design (Tools > Touch UI + Plus), loaded when the bundle starts. They set
     * editorConfig, navTabs/search/resizable and the theme. "" keeps the built-in defaults.
     */
    settingsUrl: string;
}

export interface EditorConfig {
    /** Install the page editor hook at all. */
    enabled: boolean;
    /**
     * Component resource types whose dialogs are rendered client-side:
     * exact ("mysite/components/teaser"), prefix ("mysite/components/") or "*".
     */
    enabledResourceTypes: string[];
    /** Same rule format; these always use the server-rendered dialog. */
    disabledResourceTypes: string[];
    /** If client rendering fails, request the normal server-rendered dialog instead. */
    fallbackToServer: boolean;
}

/**
 * Settings can be given before the bundle loads:
 *   window.TouchWidgetUI = { config: { debug: true }, editorConfig: { disabledResourceTypes: [...] } };
 * or changed afterwards on window.TouchWidgetUI.config / .editorConfig.
 */
const preset: { config?: Partial<Config>; editorConfig?: Partial<EditorConfig> } =
    (typeof window !== "undefined" && (window as any).TouchWidgetUI) || {};

export const config: Config = Object.assign({
    cacheDialogs: true,
    resolver: "server",
    unsupported: "server",
    unresolvedConditions: "server",
    preloadedClientlibs: ["cq.authoring.dialog", "cq.authoring.dialog.all", "cq.ui.coral.common.tagfield",
        // base libraries every author page has; a dialog clientlib's dependencies often name them
        "coralui3", "granite.ui.coral.foundation", "granite.ui.foundation", "granite.jquery", "granite.utils",
        "granite.shared", "jquery", "cq.jquery", "underscore", "cq.shared", "cq.authoring.editor.core"],
    debug: false,
    theme: "cards",
    navTabs: true,
    search: true,
    resizable: true,
    injectStyles: true,
    settingsUrl: "/bin/touch-widget-ui/config.json"
} as Config, preset.config || {});

export const editorConfig: EditorConfig = Object.assign({
    enabled: true,
    enabledResourceTypes: ["*"],
    disabledResourceTypes: [],
    fallbackToServer: true
} as EditorConfig, preset.editorConfig || {});

/** resourceType -> render function */
export const widgets: Record<string, WidgetFn> = {};

/** Strip /libs/ or /apps/ so "granite/ui/..." and "/libs/granite/ui/..." match the same renderer. */
export function normalizeType(rt: unknown): string {
    return String(rt || "").replace(/^\/(libs|apps)\//, "");
}

/** Register the render function for one or more resource types. */
export function register<F extends WidgetFn>(resourceTypes: string | string[], fn: F): F {
    ([] as string[]).concat(resourceTypes).forEach((rt) => {
        widgets[normalizeType(rt)] = fn;
    });
    return fn;
}

export function log(...args: unknown[]): void {
    if (config.debug && typeof console !== "undefined") {
        console.log("[touch-widget-ui]", ...args);
    }
}

export function warn(...args: unknown[]): void {
    if (typeof console !== "undefined") {
        console.warn("[touch-widget-ui]", ...args);
    }
}

/**
 * The namespace widgets and features use. index.ts adds the rest of the public API to it and
 * publishes it as window.TouchWidgetUI.
 */
export const TWU = {
    version: "1.0.0",
    config,
    editorConfig,
    widgets,
    register,
    normalizeType,
    log,
    warn
};
