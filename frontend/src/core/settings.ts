/*
 * Central settings: Tools > Touch X Widget - UI (stored at /conf/touch-widget-ui/settings).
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

export interface Settings extends ThemeSettings {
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

/** What GET /bin/touch-widget-ui/config.json returns. */
export interface SettingsPayload {
    path?: string;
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
    excludeGroups: []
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

/** Settings with defaults filled in; invalid stored values are ignored. */
export function withDefaults(stored: Partial<Settings> | undefined): Settings {
    const out: Settings = { ...DEFAULT_SETTINGS };
    const s = (stored || {}) as Record<string, unknown>;
    (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).forEach((key) => {
        const def = DEFAULT_SETTINGS[key];
        const value = s[key];
        if (value === undefined || value === null) {
            return;
        }
        if (typeof def === "boolean") {
            (out as any)[key] = value === true || value === "true";
        } else if (typeof def === "number") {
            const n = Number(value);
            if (isFinite(n) && n >= 0) {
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
    decls.push("--twu-accent-tint: color-mix(in srgb, " + s.accent + " 10%, transparent);");
    return selector + " {\n    " + decls.join("\n    ") + "\n}\n";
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
    loading = fetch(config.settingsUrl, { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then((res) => {
            if (!res.ok) {
                throw new Error("HTTP " + res.status);
            }
            return res.json();
        })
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
