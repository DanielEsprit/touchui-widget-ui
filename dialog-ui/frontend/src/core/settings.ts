/*
 * The settings of a dialog design: Tools > Touch UI + Plus > Dialog Designs (stored below
 * /conf/touch-widget-ui/dialog-designs; each site chooses one in the Configuration Browser).
 *
 * The bundle fetches them once when it loads (config.settingsUrl) and applies them:
 *   - enabled + the component rules  -> editorConfig (which dialogs are rendered client-side)
 *   - navTabs / search / resizable   -> config
 *   - colours and sizes              -> a <style id="touch-widget-ui-theme"> with --twu-* overrides
 *
 * The server only stores what was changed; everything else is the default below. The config
 * app uses the same functions for its live preview.
 */
import { config, editorConfig, log, warn } from "./namespace";
import { isContextReference as isReference, parseReferences, replaceReferences } from "@shared/references";
import { pagePath, toPixels } from "@shared/values";
import { whenValueContexts } from "./valuecontexts";

export interface ThemeSettings {
    accent: string;
    text: string;
    textMuted: string;
    textSubtle: string;
    surface: string;
    card: string;
    cardBorder: string;
    divider: string;
    inputBorder: string;
    radiusDialog: number;
    radiusCard: number;
    radiusControl: number;
    cardPadding: number;
    gap: number;
    navWidth: number;
    subnavWidth: number;
    fieldMin: number;
    dialogWidth: number;
    dialogHeight: number;
}

/**
 * Parts of the dialog that can be themed on their own. Each has its own colours (the nine theme
 * colours, re-declared on the part so everything inside it picks them up) and its own spacing.
 * A value left empty falls back to the whole-dialog value; a multifield inside a card falls back
 * to the cards' values first.
 */
export type SectionId = "header" | "sidebar" | "cards" | "multifield";
export type SectionColor = "accent" | "text" | "textMuted" | "textSubtle" | "surface" | "card" | "cardBorder" | "divider" | "inputBorder";
export type SectionSize = "paddingY" | "paddingX" | "gap" | "radius" | "radiusControl";
export type SectionKey = `${SectionId}${Capitalize<SectionColor | SectionSize>}`;

export const SECTION_IDS: SectionId[] = ["header", "sidebar", "cards", "multifield"];
export const SECTION_COLORS: SectionColor[] = ["accent", "text", "textMuted", "textSubtle", "surface", "card", "cardBorder",
    "divider", "inputBorder"];

/** What each section part is, in the dialog (relative to the cards theme). */
export const SECTION_SCOPES: Record<SectionId, string[]> = {
    header: ["form.cq-dialog > ._coral-Dialog-header", "form.cq-dialog > coral-dialog-footer"],
    sidebar: [".cq-dialog-content > coral-tabview > coral-tablist"],
    cards: [".cq-dialog-content > coral-tabview > coral-panelstack", ".cq-dialog-content:not(:has(> coral-tabview))"],
    multifield: ["coral-multifield"]
};

/**
 * The spacing of each section: the custom property a value sets, and what it is when left empty
 * (a number of pixels, or the whole-dialog setting it follows). Order is the order in the console.
 */
export const SECTION_SIZES: Record<SectionId, Partial<Record<SectionSize, { prop: string; fallback: number | keyof ThemeSettings }>>> = {
    header: {
        paddingY: { prop: "--twu-header-padding-y", fallback: 6 },
        paddingX: { prop: "--twu-header-padding-x", fallback: 24 },
        gap: { prop: "--twu-header-gap", fallback: 4 },
        radius: { prop: "--twu-radius-control", fallback: "radiusControl" }
    },
    sidebar: {
        paddingY: { prop: "--twu-sidebar-padding-y", fallback: 16 },
        paddingX: { prop: "--twu-sidebar-padding-x", fallback: 12 },
        gap: { prop: "--twu-sidebar-gap", fallback: 2 },
        radius: { prop: "--twu-radius-control", fallback: "radiusControl" }
    },
    cards: {
        paddingY: { prop: "--twu-cards-padding-y", fallback: "cardPadding" },
        paddingX: { prop: "--twu-cards-padding-x", fallback: "cardPadding" },
        gap: { prop: "--twu-gap", fallback: "gap" },
        radius: { prop: "--twu-radius-card", fallback: "radiusCard" },
        radiusControl: { prop: "--twu-radius-control", fallback: "radiusControl" }
    },
    multifield: {
        paddingY: { prop: "--twu-multifield-padding-y", fallback: 12 },
        paddingX: { prop: "--twu-multifield-padding-x", fallback: 16 },
        gap: { prop: "--twu-multifield-gap", fallback: 8 },
        radius: { prop: "--twu-multifield-radius", fallback: "radiusControl" },
        radiusControl: { prop: "--twu-radius-control", fallback: "radiusControl" }
    }
};

/** Colours a section also maps to a property of its own (where the stylesheet has no theme colour). */
const SECTION_COLOR_EXTRAS: Partial<Record<SectionId, Partial<Record<SectionColor, string>>>> = {
    multifield: { cardBorder: "--twu-multifield-border" }
};

/** "header" + "cardBorder" -> "headerCardBorder" */
export function sectionKey(section: SectionId, key: SectionColor | SectionSize): SectionKey {
    return (section + key.charAt(0).toUpperCase() + key.slice(1)) as SectionKey;
}

/** Every per-section setting, with its kind. */
export const SECTION_KEYS: Record<string, "color" | "size"> = (() => {
    const out: Record<string, "color" | "size"> = {};
    SECTION_IDS.forEach((id) => {
        SECTION_COLORS.forEach((c) => { out[sectionKey(id, c)] = "color"; });
        (Object.keys(SECTION_SIZES[id]) as SectionSize[]).forEach((k) => { out[sectionKey(id, k)] = "size"; });
    });
    return out;
})();

export type SectionSettings = Record<SectionKey, string | number>;

/** What a setting is: decides how a typed value is checked. */
export function kindOf(key: string): "boolean" | "color" | "size" | "list" | undefined {
    if (SECTION_KEYS[key]) {
        return SECTION_KEYS[key];
    }
    const def = (DEFAULT_SETTINGS as any)[key];
    return typeof def === "boolean" ? "boolean" : typeof def === "number" ? "size" : Array.isArray(def) ? "list"
        : typeof def === "string" ? "color" : undefined;
}

/** The section a section's colours fall back to before the whole dialog (multifields sit in cards). */
const SECTION_PARENT: Partial<Record<SectionId, SectionId>> = { multifield: "cards" };

/**
 * The value a section shows while its own is empty: the enclosing section's, else the
 * whole-dialog setting (colours) or the section's default (spacing).
 */
export function inheritedValue(s: Settings, section: SectionId, key: SectionColor | SectionSize): string | number {
    const size = SECTION_SIZES[section][key as SectionSize];
    if (size) {
        return typeof size.fallback === "number" ? size.fallback : s[size.fallback];
    }
    const parent = SECTION_PARENT[section];
    if (parent) {
        const own = s[sectionKey(parent, key)];
        if (own !== "" && own !== undefined) {
            return own;
        }
    }
    return s[key as SectionColor];
}

export interface Settings extends ThemeSettings, SectionSettings {
    /** Render component dialogs client-side at all. */
    enabled: boolean;
    navTabs: boolean;
    search: boolean;
    resizable: boolean;
    /** Resource type rules (exact, "prefix/" or "*") whose dialogs are rendered client-side. Empty: all. */
    includeTypes: string[];
    excludeTypes: string[];
    /** Component groups (componentGroup) whose components are included / excluded. */
    includeGroups: string[];
    excludeGroups: string[];
}

/** A named set of settings, and the configurations (/conf/mysite) that have chosen it. */
export interface DialogDesign {
    id: string;
    title: string;
    modified?: string | null;
    modifiedBy?: string;
    usedBy: { path: string; title: string }[];
}

/** What GET /bin/touch-widget-ui/config.json returns. */
export interface SettingsPayload {
    path?: string;
    /** The design the settings are from; none when the page's site has not chosen one (the defaults). */
    design?: DialogDesign;
    settings: Partial<Settings>;
    /** The component rules with groups already resolved to resource types by the server. */
    editor?: { enabledResourceTypes?: string[]; disabledResourceTypes?: string[] };
}

export const DEFAULT_SETTINGS: Settings = {
    enabled: true,
    navTabs: true,
    search: true,
    resizable: true,
    accent: "#1473e6",
    text: "#222222",
    textMuted: "#505050",
    textSubtle: "#6a6a6a",
    surface: "#f3f3f3",
    card: "#ffffff",
    cardBorder: "#e3e3e3",
    divider: "#e6e6e6",
    inputBorder: "#cacaca",
    radiusDialog: 10,
    radiusCard: 8,
    radiusControl: 6,
    cardPadding: 20,
    gap: 16,
    navWidth: 184,
    subnavWidth: 148,
    fieldMin: 200,
    dialogWidth: 800,
    dialogHeight: 820,
    includeTypes: [],
    excludeTypes: [],
    includeGroups: [],
    excludeGroups: [],
    // per-section values: empty means "as the whole dialog"
    ...(Object.keys(SECTION_KEYS).reduce((all, key) => {
        all[key] = "";
        return all;
    }, {} as Record<string, string>) as SectionSettings)
};

/** Theme setting -> the custom property it sets (see styles/cards.css). */
export const THEME_PROPERTIES: Record<keyof ThemeSettings, string> = {
    accent: "--twu-accent",
    text: "--twu-text",
    textMuted: "--twu-text-muted",
    textSubtle: "--twu-text-subtle",
    surface: "--twu-surface",
    card: "--twu-card",
    cardBorder: "--twu-card-border",
    divider: "--twu-divider",
    inputBorder: "--twu-input-border",
    radiusDialog: "--twu-radius-dialog",
    radiusCard: "--twu-radius-card",
    radiusControl: "--twu-radius-control",
    cardPadding: "--twu-card-padding",
    gap: "--twu-gap",
    navWidth: "--twu-nav-width",
    subnavWidth: "--twu-subnav-width",
    fieldMin: "--twu-field-min",
    dialogWidth: "--twu-dialog-width",
    dialogHeight: "--twu-dialog-height"
};

export const THEME_STYLE_ID = "touch-widget-ui-theme";

const COLOR = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgba?|hsla?)\([0-9.,%\s]+\))$/i;

export function isColor(value: unknown): value is string {
    return typeof value === "string" && COLOR.test(value.trim());
}

/**
 * Settings with defaults filled in; invalid stored values are ignored. A colour or a size may be
 * a value context reference (${design:token.x}, ${namespace:key}): callers that
 * can look its value up keep it (keepReferences) and then fill it in (resolveReferences); otherwise the default applies. Sizes may be "12px" or "0.75rem" (a token's value).
 */
export function withDefaults(stored: Partial<Settings> | undefined, keepReferences = false): Settings {
    const out: Settings = { ...DEFAULT_SETTINGS };
    const s = (stored || {}) as Record<string, unknown>;
    (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).forEach((key) => {
        const def = DEFAULT_SETTINGS[key];
        const value = s[key];
        if (value === undefined || value === null) {
            return;
        }
        const sectionKind = SECTION_KEYS[key];
        if (keepReferences && (sectionKind || typeof def === "number" || typeof def === "string") && isReference(value)) {
            (out as any)[key] = String(value).trim();
            return;
        }
        if (sectionKind) {
            const v = String(value).trim();
            const n = v === "" ? NaN : toPixels(v);
            if (sectionKind === "size" && n !== null && isFinite(n) && n >= 0) {
                (out as any)[key] = Math.round(n);
            } else if (sectionKind === "color" && isColor(v)) {
                (out as any)[key] = v;
            }
            return;
        }
        if (typeof def === "boolean") {
            (out as any)[key] = value === true || value === "true";
        } else if (typeof def === "number") {
            const n = toPixels(value);
            if (n !== null && isFinite(n) && n >= 0) {
                (out as any)[key] = Math.round(n);
            }
        } else if (Array.isArray(def)) {
            (out as any)[key] = ([] as unknown[]).concat(value).map(String).filter(Boolean);
        } else if (isColor(value)) {
            (out as any)[key] = value.trim();
        }
    });
    return out;
}

/**
 * The settings with their references replaced by the values (values: by reference as written,
 * ${namespace:key}; a reference without a value falls back to the default).
 */
export function resolveReferences(settings: Settings, values: Record<string, string>): Settings {
    const out: Record<string, unknown> = { ...settings };
    Object.keys(out).forEach((key) => {
        if (isReference(out[key])) {
            out[key] = replaceReferences(String(out[key]), values);
        }
    });
    return withDefaults(out as Partial<Settings>);
}

/** The references the settings hold. */
export function settingsReferences(settings: Settings): string[] {
    const out: string[] = [];
    Object.keys(settings).forEach((key) => {
        const v = (settings as any)[key];
        if (typeof v === "string") {
            parseReferences(v).forEach((r) => out.indexOf(r.raw) < 0 && out.push(r.raw));
        }
    });
    return out;
}

/** Where the theme applies: the cards theme, and rich tooltips (Coral moves them to <body> when open). */
export const THEME_SELECTOR = ":root .twu-theme-cards, :root .twu-Tooltip";

/** The theme as CSS custom properties, scoped to the cards theme. */
export function themeCss(settings: Partial<Settings>, selector = THEME_SELECTOR): string {
    const s = withDefaults(settings);
    const decls = (Object.keys(THEME_PROPERTIES) as (keyof ThemeSettings)[]).map((key) => {
        const value = s[key];
        return THEME_PROPERTIES[key] + ": " + (typeof value === "number" ? value + "px" : value) + ";";
    });
    // the selection tint follows the accent colour
    decls.push("--twu-accent-tint: " + tint(s.accent) + ";");
    let css = selector + " {\n    " + decls.join("\n    ") + "\n}\n";
    // each section re-declares what it sets, so it applies to everything inside that part
    const roots = selector.split(",").map((r) => r.trim()).filter((r) => r.indexOf("twu-theme-cards") >= 0);
    SECTION_IDS.forEach((id) => {
        const own = sectionCss(s, id);
        if (own.length && roots.length) {
            const scoped = roots.reduce((all, root) => all.concat(SECTION_SCOPES[id].map((part) => root + " " + part)), [] as string[]);
            css += scoped.join(",\n") + " {\n    " + own.join("\n    ") + "\n}\n";
        }
    });
    return css;
}

function tint(accent: string): string {
    return "color-mix(in srgb, " + accent + " 10%, transparent)";
}

/** The declarations of one section (only the values it sets). */
export function sectionCss(s: Settings, id: SectionId): string[] {
    const decls: string[] = [];
    SECTION_COLORS.forEach((c) => {
        const value = s[sectionKey(id, c)];
        if (value === "" || value === undefined) {
            return;
        }
        decls.push(THEME_PROPERTIES[c] + ": " + value + ";");
        if (c === "accent") {
            decls.push("--twu-accent-tint: " + tint(String(value)) + ";");
        }
        const extra = SECTION_COLOR_EXTRAS[id] && SECTION_COLOR_EXTRAS[id]![c];
        if (extra) {
            decls.push(extra + ": " + value + ";");
        }
    });
    (Object.keys(SECTION_SIZES[id]) as SectionSize[]).forEach((k) => {
        const value = s[sectionKey(id, k)];
        if (typeof value === "number") {
            decls.push(SECTION_SIZES[id][k]!.prop + ": " + value + "px;");
        }
    });
    return decls;
}

/** Write the theme into the page (replacing the previous one). */
export function applyTheme(settings: Partial<Settings>, doc: Document = document): HTMLStyleElement {
    let style = doc.getElementById(THEME_STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
        style = doc.createElement("style");
        style.id = THEME_STYLE_ID;
        (doc.head || doc.documentElement).appendChild(style);
    }
    style.textContent = themeCss(settings);
    return style;
}

/**
 * The component rules for settings, as editorConfig lists. Groups need the group -> types map
 * (the server resolves them for the editor; the config app has the component list).
 */
export function editorRules(s: Settings, groupMembers: Record<string, string[]> = {}):
    { enabledResourceTypes: string[]; disabledResourceTypes: string[] } {
    const members = (groups: string[]) => groups.reduce((all, g) => all.concat(groupMembers[g] || []), [] as string[]);
    const unique = (list: string[]) => list.filter((v, i) => list.indexOf(v) === i);
    const include = s.includeTypes.concat(members(s.includeGroups));
    return {
        enabledResourceTypes: s.includeTypes.length || s.includeGroups.length ? unique(include) : ["*"],
        disabledResourceTypes: unique(s.excludeTypes.concat(members(s.excludeGroups)))
    };
}

/** Apply loaded settings to config, editorConfig and the theme. */
export function applySettings(payload: SettingsPayload): Settings {
    const s = withDefaults(payload.settings);
    editorConfig.enabled = s.enabled;
    const rules = payload.editor && payload.editor.enabledResourceTypes ? payload.editor : editorRules(s);
    editorConfig.enabledResourceTypes = (rules.enabledResourceTypes || ["*"]).slice();
    editorConfig.disabledResourceTypes = (rules.disabledResourceTypes || []).slice();
    config.navTabs = s.navTabs;
    config.search = s.search;
    config.resizable = s.resizable;
    if (typeof document !== "undefined") {
        applyTheme(s);
    }
    current = s;
    return s;
}

let current: Settings | null = null;
let loading: Promise<Settings | null> | null = null;

/** The settings in effect (null before they are loaded, or when loading is off). */
export function currentSettings(): Settings | null {
    return current;
}

/** True once the settings are known (loaded, failed, or switched off). */
export function settingsSettled(): boolean {
    return !config.settingsUrl || settled;
}
let settled = false;

/** The payload with the value references in its settings replaced, for a page (when value contexts are installed). */
async function withValues(payload: SettingsPayload, page: string | null): Promise<SettingsPayload> {
    const settings = withDefaults(payload.settings, true);
    const refs = settingsReferences(settings);
    if (!page || !refs.length) {
        return payload;
    }
    const contexts = await whenValueContexts();
    if (!contexts) {
        log("The settings use value references, but value contexts are not installed: defaults instead of", refs);
        return payload;
    }
    return { ...payload, settings: resolveReferences(settings, await contexts.contexts.resolve(page, refs)) };
}

/**
 * Fetch and apply the central settings, once. Resolves with them, or null when there are none
 * (no settingsUrl, servlet missing, no read access): the built-in defaults and any preset stay.
 */
export function loadSettings(force?: boolean): Promise<Settings | null> {
    if (!config.settingsUrl) {
        settled = true;
        return Promise.resolve(null);
    }
    if (loading && !force) {
        return loading;
    }
    const page = pagePath();
    const url = page ? config.settingsUrl + (config.settingsUrl.indexOf("?") < 0 ? "?" : "&") + "path=" + encodeURIComponent(page)
        : config.settingsUrl;
    loading = fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then((res) => {
            if (!res.ok) {
                throw new Error("HTTP " + res.status);
            }
            return res.json();
        })
        .then((payload: SettingsPayload) => withValues(payload, page))
        .then((payload: SettingsPayload) => {
            const s = applySettings(payload);
            log("Settings loaded", s, editorConfig);
            return s;
        }, (err) => {
            warn("Central settings not loaded (" + config.settingsUrl + "), using the defaults.", err);
            return null;
        })
        .then((s) => {
            settled = true;
            return s;
        });
    return loading;
}
