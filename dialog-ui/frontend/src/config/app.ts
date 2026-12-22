/*
 * Tools > Touch UI + Plus > Dialog Designs: the console (dist/touch-widget-ui-config.js).
 *
 * Runs on /apps/touch-ui-plus/dialog-ui/content/console.html, a Granite shell page that also loads the
 * main bundle (window.TouchWidgetUI). Everything stateful goes through that bundle, so the preview
 * is rendered and themed by exactly the code the page editor runs:
 *   - the form edits a Settings object (see core/settings.ts)
 *   - every change re-applies the theme (TouchWidgetUI.settings.applyTheme) and, for the
 *     feature switches, re-renders the preview dialog
 *   - Save posts the settings to /bin/touch-widget-ui/config.json?design=<id> (core bundle, SettingsServlet)
 *
 * The side panel lists the designs (the page is blank until one is created); ?design=<id> in the address
 * says which is open, the first one otherwise. The frame is shared with the other consoles (@shared/console).
 * Which site uses which design is chosen in the Configuration Browser.
 */
import type { TouchWidgetUIApi } from "../index";
import type { DialogDesign, Settings, SettingsPayload, ThemeSettings } from "../core/settings";
import type { DialogNode } from "../core/types";
import { isContextReference as isReference, parseReferences, replaceReferences } from "@shared/references";
import { drawBlank, drawConsole, drawSidePanel, headerHtml, showUnsaved } from "@shared/console";
import { valueContexts, whenValueContexts } from "../core/valuecontexts";
import { settingsReferences } from "../core/settings";
import previewDialog from "./preview-dialog.json";
import previewContent from "./preview-content.json";
import css from "./config.css?inline";

interface Component {
    resourceType: string;
    title: string;
    group: string | null;
    hasDialog: boolean;
}

type ListKey = "includeTypes" | "excludeTypes" | "includeGroups" | "excludeGroups";

const CONFIG_URL = "/bin/touch-widget-ui/config.json";
const DESIGNS_URL = "/bin/touch-widget-ui/designs.json";
const SITE_URL = "/bin/touch-widget-ui/site.json";
const CONF_LIST = "/libs/granite/configurations/content/view.html/conf";
const CONF_BROWSER = "/libs/granite/configurations/content/edit.html";

interface Container {
    path: string;
    title: string;
    /** The id of the design it has chosen; empty when it has not. */
    dialogDesign: string;
}
const COMPONENTS_URL = "/bin/touch-widget-ui/components.json";
const CSRF_URL = "/libs/granite/csrf/token.json";
const SAMPLE = "sample";
const PREVIEW_TYPE = "touch-widget-ui/preview";
/** Content path the resolver is given for component previews (nothing is read or written there). */
const PREVIEW_CONTENT = "/conf/touch-widget-ui/preview";
const RESIZE_STORAGE_KEY = "touch-widget-ui.dialogSize";

const COLORS: [keyof ThemeSettings, string][] = [
    ["accent", "Accent"],
    ["text", "Text"],
    ["textMuted", "Labels"],
    ["textSubtle", "Secondary text"],
    ["surface", "Dialog background"],
    ["card", "Cards"],
    ["cardBorder", "Card border"],
    ["divider", "Dividers"],
    ["inputBorder", "Field border"]
];

const SIZES: [keyof ThemeSettings, string][] = [
    ["dialogWidth", "Dialog width"],
    ["dialogHeight", "Dialog height"],
    ["navWidth", "Tab list width"],
    ["subnavWidth", "Inner tab list width"],
    ["cardPadding", "Card padding"],
    ["gap", "Space between cards"],
    ["fieldMin", "Minimum field width"],
    ["radiusDialog", "Dialog corner radius"],
    ["radiusCard", "Card corner radius"],
    ["radiusControl", "Field corner radius"]
];

type SectionId = "header" | "sidebar" | "cards" | "multifield";
/** A part of the preview: a section, or the whole dialog. */
type Part = SectionId | "dialog";

interface SectionInfo {
    title: string;
    /** What the overlay on the preview calls it. */
    short: string;
    intro: string;
    colors?: Record<string, string>;
    sizes: Record<string, string>;
}

/** The themable parts, in the order of the accordions. Labels say what a value changes in that part. */
const SECTIONS: Record<SectionId, SectionInfo> = {
    header: {
        title: "Top section",
        short: "Top section",
        intro: "The title bar: the dialog title, search, help, fullscreen, Cancel and Done.",
        colors: { card: "Background", divider: "Bottom border", accent: "Done button", textMuted: "Icons" },
        sizes: { paddingY: "Top and bottom padding", paddingX: "Side padding", gap: "Space between buttons",
            radius: "Button corner radius" }
    },
    sidebar: {
        title: "Sidebar",
        short: "Sidebar",
        intro: "The list of tabs on the left (on top when side navigation is off).",
        colors: { card: "Background", divider: "Side border", accent: "Selected tab", textMuted: "Tab text", text: "Tab text on hover" },
        sizes: { paddingY: "Top and bottom padding", paddingX: "Side padding", gap: "Space between tabs",
            radius: "Tab corner radius" }
    },
    cards: {
        title: "Cards",
        short: "Card",
        intro: "The panels of fields, and the area behind them.",
        colors: { surface: "Background behind cards", card: "Card background", cardBorder: "Card border" },
        sizes: { paddingY: "Card padding, top and bottom", paddingX: "Card padding, sides", gap: "Space between cards and fields",
            radius: "Card corner radius", radiusControl: "Field corner radius" }
    },
    multifield: {
        title: "Multifields",
        short: "Multifield",
        intro: "The items of every multifield. Empty values follow the cards, then the whole dialog.",
        colors: { card: "Item background", cardBorder: "Item border", accent: "Item bar and accent" },
        sizes: { paddingY: "Item padding, top and bottom", paddingX: "Item padding, left", gap: "Space between items",
            radius: "Item corner radius", radiusControl: "Field corner radius" }
    }
};

/** A card in the preview (styles/cards.css). */
const CARD_SELECTOR = [
    ".coral-FixedColumn > .coral-FixedColumn-column",
    ".coral-Form-fieldset",
    ".coral-Well",
    ".cq-dialog-content > coral-tabview > coral-panelstack > coral-panel > coral-panel-content > *:has(> .coral-Form-fieldwrapper)",
    ".cq-dialog-content > coral-tabview > coral-panelstack > coral-panel > coral-panel-content > * > .foundation-layout-util-vmargin:has(> .coral-Form-fieldwrapper)"
].join(", ");

// ------------------------------------------------------------------ what each setting pulses

/**
 * How a setting is shown in the preview:
 *   box          a ring around the element (colours)
 *   x / y        bars on the left and right / above and below (widths / heights)
 *   corners      the four corners (radii)
 *   pad*         the padding inside the element (all sides, sides, top and bottom, left)
 *   gap          the spaces between the element's children
 *   to-right     the space from the element to the dialog's right edge
 *   edge-*       one edge (a divider line, the multifield bar)
 */
type Shape = "box" | "x" | "y" | "corners" | "pad" | "pad-x" | "pad-y" | "pad-left" | "gap" | "to-right" |
    "edge-bottom" | "edge-right" | "edge-left";

interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

interface Target {
    sel: string;
    shape: Shape;
}

const FORM = ":form";
const MAX_MARKED = 24;

const HEADER = ":scope > ._coral-Dialog-header";
const HEADER_BAR = "coral-dialog-header.cq-dialog-header";
const FOOTER = ":scope > coral-dialog-footer";
const HEADER_BUTTONS = HEADER + " .cq-dialog-header-action, " + FOOTER + " .cq-dialog-header-action";
const HEADER_ICONS = HEADER + " .cq-dialog-actions > .cq-dialog-header-action:not(.cq-dialog-cancel):not(.cq-dialog-submit), " +
    HEADER + " .twu-Search-toggle";
const DONE = ".cq-dialog-submit";
const SIDEBAR = ".cq-dialog-content > coral-tabview > coral-tablist";
const TABS = SIDEBAR + " > coral-tab";
const CONTENT = ".cq-dialog-content > coral-tabview > coral-panelstack, .cq-dialog-content:not(:has(> coral-tabview))";
const CARD_LISTS = ".cq-dialog-content > coral-tabview > coral-panelstack > coral-panel > coral-panel-content > *, " +
    ".cq-dialog-content:not(:has(> coral-tabview))";
const MULTIFIELD = "coral-multifield";
const ITEM = "coral-multifield-item";
const INPUTS = "input._coral-Textfield, textarea._coral-Textfield, coral-select > button._coral-FieldButton, ._coral-InputGroup, ._coral-Stepper";
const LABELS = ".coral-Form-fieldlabel, .coral-Form-fieldset-legend";

/** `sel` inside each of the scopes. */
function inside(scopes: string, sel: string): string {
    return scopes.split(/,\s*/).reduce((all, scope) =>
        all.concat(sel.split(/,\s*/).map((s) => scope + " " + s)), [] as string[]).join(", ");
}

const t = (sel: string, shape: Shape = "box"): Target => ({ sel, shape });

/** What a part is outlined by when nothing more precise is there. */
const PART_ELEMENT: Record<Part, string> = {
    dialog: FORM,
    header: HEADER,
    sidebar: SIDEBAR,
    cards: CARD_SELECTOR,
    multifield: MULTIFIELD
};

/** The elements each section's colours paint (styles/cards.css). */
const COLOR_TARGETS: Record<SectionId, Record<string, Target[]>> = {
    header: {
        accent: [t(DONE)],
        text: [t(".twu-Dialog-title"), t(FOOTER + " .cq-dialog-cancel")],
        textMuted: [t(HEADER_ICONS)],
        textSubtle: [t(".twu-Dialog-subtitle")],
        surface: [t(HEADER + " .twu-Search-input")],
        card: [t(HEADER)],
        divider: [t(HEADER, "edge-bottom")],
        inputBorder: [t(HEADER + " .twu-Search-input")]
    },
    sidebar: {
        accent: [t(TABS + ".is-selected")],
        text: [t(TABS + ":not(.is-selected)")],
        textMuted: [t(TABS + ":not(.is-selected)")],
        card: [t(SIDEBAR)],
        divider: [t(SIDEBAR, "edge-right")]
    },
    cards: {
        accent: [t(inside(CONTENT, "coral-tab.is-selected")), t(inside(CONTENT, ITEM), "edge-left")],
        text: [t(inside(CONTENT, LABELS))],
        textMuted: [t(inside(CONTENT, ".coral-Form-fieldinfo"))],
        textSubtle: [t(inside(CONTENT, ".coral-Form-fielddescription"))],
        surface: [t(CONTENT)],
        card: [t(CARD_SELECTOR)],
        cardBorder: [t(CARD_SELECTOR)],
        divider: [t(inside(CONTENT, "coral-accordion-item"), "edge-bottom")],
        inputBorder: [t(inside(CONTENT, INPUTS))]
    },
    multifield: {
        accent: [t(ITEM, "edge-left")],
        text: [t(inside(MULTIFIELD, LABELS))],
        textMuted: [t(inside(MULTIFIELD, ".coral-Form-fieldinfo"))],
        textSubtle: [t(inside(MULTIFIELD, ".coral-Form-fielddescription"))],
        card: [t(ITEM)],
        cardBorder: [t(ITEM)],
        inputBorder: [t(inside(MULTIFIELD, INPUTS))]
    }
};

/** What each section's spacing changes. */
const SIZE_TARGETS: Record<SectionId, Record<string, Target[]>> = {
    header: {
        paddingY: [t(HEADER_BAR, "pad-y")],
        paddingX: [t(HEADER_BAR, "pad-left"), t(FOOTER, "to-right")],
        gap: [t(HEADER + " .cq-dialog-actions", "gap"), t(FOOTER, "gap")],
        radius: [t(HEADER_BUTTONS, "corners")]
    },
    sidebar: {
        paddingY: [t(SIDEBAR, "pad-y")],
        paddingX: [t(SIDEBAR, "pad-x")],
        gap: [t(SIDEBAR, "gap")],
        radius: [t(TABS, "corners")]
    },
    cards: {
        paddingY: [t(CARD_SELECTOR, "pad-y")],
        paddingX: [t(CARD_SELECTOR, "pad-x")],
        gap: [t(CARD_LISTS, "gap"), t(CARD_SELECTOR, "gap")],
        radius: [t(CARD_SELECTOR, "corners")],
        radiusControl: [t(inside(CONTENT, INPUTS), "corners")]
    },
    multifield: {
        paddingY: [t(ITEM, "pad-y")],
        paddingX: [t(ITEM, "pad-left")],
        gap: [t(MULTIFIELD, "gap")],
        radius: [t(ITEM, "corners")],
        radiusControl: [t(inside(MULTIFIELD, INPUTS), "corners")]
    }
};

/** What each whole-dialog size changes. */
const DIALOG_SIZE_TARGETS: Record<string, Target[]> = {
    dialogWidth: [t(FORM, "x")],
    dialogHeight: [t(FORM, "y")],
    navWidth: [t(SIDEBAR, "x")],
    subnavWidth: [t("coral-tabview coral-tabview._coral-TabView--vertical > coral-tablist", "x")],
    fieldMin: [t(inside(CONTENT, ".coral-Form-fieldwrapper"), "x")],
    cardPadding: [t(CARD_SELECTOR, "pad")],
    gap: SIZE_TARGETS.cards.gap,
    radiusDialog: [t(FORM, "corners")],
    radiusCard: [t(CARD_SELECTOR, "corners")],
    radiusControl: [t(INPUTS, "corners"), t(HEADER_BUTTONS, "corners"), t(TABS, "corners")]
};

/** The marks for a setting: `key` is a whole-dialog setting, or a section's own name (paddingY, accent). */
function pulseTargets(part: Part, key: string): Target[] {
    if (part === "dialog") {
        if (DIALOG_SIZE_TARGETS[key]) {
            return DIALOG_SIZE_TARGETS[key];
        }
        // a whole-dialog colour paints the same things in every section
        const colors = (Object.keys(COLOR_TARGETS) as SectionId[]).reduce((all, id) => all.concat(COLOR_TARGETS[id][key] || []), [] as Target[]);
        return colors.length ? colors : [t(FORM)];
    }
    return (SIZE_TARGETS[part] && SIZE_TARGETS[part][key]) || (COLOR_TARGETS[part] && COLOR_TARGETS[part][key]) || [t(PART_ELEMENT[part])];
}

const FEATURES: [keyof Settings, string, string][] = [
    ["navTabs", "Tabs as a side navigation", "The dialog's top-level tabs become a list on the left."],
    ["search", "Property search", "A search box in the dialog header that finds fields by label, name or description."],
    ["resizable", "Resizable dialogs", "A grip in the bottom-right corner; the size is remembered per component."]
];

const LISTS: [ListKey, string, string][] = [
    ["includeTypes", "Resource types", "Exact types (mysite/components/teaser) or prefixes ending in / (mysite/components/). Empty: every component."],
    ["includeGroups", "Component groups", "Every component in these groups."],
    ["excludeTypes", "Resource types", "These always use AEM's standard dialog, even when included above."],
    ["excludeGroups", "Component groups", "Every component in these groups uses AEM's standard dialog."]
];

const w = window as any;

function api(): TouchWidgetUIApi {
    return w.TouchWidgetUI;
}

function esc(value: unknown): string {
    return String(value === undefined || value === null ? "" : value)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
}

function matchesRule(type: string, rule: string): boolean {
    return rule === "*" || (rule.charAt(rule.length - 1) === "/" ? type.indexOf(rule) === 0 : rule === type);
}

async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (!res.ok) {
        throw new Error(url + ": HTTP " + res.status);
    }
    return res.json();
}

function foundationUi(): any {
    const $ = w.jQuery || w.$;
    return $ && $(window).adaptTo ? $(window).adaptTo("foundation-ui") : null;
}

function notify(message: string, type: "success" | "error" | "info"): void {
    const ui = foundationUi();
    if (ui && ui.notify) {
        ui.notify(type === "error" ? "Error" : "", message, type);
    } else if (type === "error") {
        w.alert(message);
    }
}

/** POST a form with the CSRF token; an error carries the server's message. */
async function postForm<T>(url: string, body: URLSearchParams): Promise<T> {
    const token = await getJson<{ token: string }>(CSRF_URL).then((r) => r.token, () => "");
    body.set("_charset_", "utf-8");
    const res = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: { "CSRF-Token": token, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", Accept: "application/json" },
        body: body.toString()
    });
    if (!res.ok) {
        const doc = new DOMParser().parseFromString(await res.text(), "text/html");
        throw new Error((doc.querySelector("title, h1")?.textContent || "HTTP " + res.status).trim().replace(/^\d{3} (?=\S)/, "")); // AEM's error page: "400 <message>"
    }
    return res.json();
}

/** Ask for a design's name. `submit` rejects to keep the dialog open with its message. */
function askName(title: string, action: string, value: string, submit: (name: string) => Promise<void>): void {
    document.querySelectorAll(".twu-Config-nameDialog").forEach((old) => old.remove());
    const dialog = new w.Coral.Dialog().set({
        header: { innerHTML: esc(title) },
        content: {
            innerHTML: "<form class='twu-Config-name'><label class='twu-Config-label' for='twu-config-name'>Name</label>" +
                "<input is='coral-textfield' id='twu-config-name' maxlength='100' autocomplete='off' value='" + esc(value) + "'>" +
                "<p class='twu-Config-nameError' role='alert' hidden></p></form>"
        },
        footer: {
            innerHTML: "<button is='coral-button' type='button' variant='quiet' coral-close>Cancel</button>" +
                "<button is='coral-button' type='button' variant='primary' class='twu-Config-nameSubmit'>" + esc(action) + "</button>"
        }
    });
    dialog.classList.add("twu-Config-nameDialog");
    document.body.appendChild(dialog);
    const input = dialog.querySelector("#twu-config-name") as HTMLInputElement;
    const error = dialog.querySelector(".twu-Config-nameError") as HTMLElement;
    let busy = false;
    const run = async () => {
        if (busy) {
            return;
        }
        busy = true;
        error.hidden = true;
        try {
            if (!input.value.trim()) {
                throw new Error("Give the dialog design a name");
            }
            await submit(input.value.trim());
            dialog.hide();
        } catch (err) {
            error.textContent = (err as Error).message;
            error.hidden = false;
            input.focus();
        }
        busy = false;
    };
    dialog.querySelector("form").addEventListener("submit", (e: Event) => {
        e.preventDefault();
        run();
    });
    dialog.querySelector(".twu-Config-nameSubmit").addEventListener("click", run);
    dialog.on("coral-overlay:close", (e: Event) => e.target === dialog && dialog.remove());
    dialog.on("coral-overlay:open", () => input.select());
    dialog.show();
}

function unavailable(err: Error): string {
    return "<coral-alert variant='error'><coral-alert-header>Dialog designs not available</coral-alert-header>" +
        "<coral-alert-content>" + esc(err.message) + ". Is the Touch UI + Plus core bundle installed and active?" +
        "</coral-alert-content></coral-alert>";
}

class ConfigApp {
    private settings!: Settings;
    private saved = "";
    private components: Component[] = [];
    private groups: Record<string, string[]> = {};
    private preview = SAMPLE;
    private renderToken = 0;
    private openToken = 0;
    private stage!: HTMLElement;
    private overlays!: HTMLElement;
    /** The part of the preview under the pointer. */
    private hovered: { part: Part; el: Element } | null = null;
    private designs: DialogDesign[] = [];
    /** The open design; null while there is none. */
    private design: DialogDesign | null = null;
    /** What is right of the side panel. */
    private main!: HTMLElement;
    /**
     * The configuration (/conf/mysite) value references get their values from while editing, or null:
     * a design is shared, so a reference has another value in each site.
     */
    private conf: string | null = null;
    private containers: Container[] = [];
    /** The values of the references the settings hold (by reference), for the preview. */
    private values: Record<string, string> = {};
    /** The value contexts that have values for this configuration (their titles). */
    private sources: string[] = [];

    constructor(private readonly root: HTMLElement) {}

    private configUrl(id: string): string {
        return CONFIG_URL + "?design=" + encodeURIComponent(id);
    }

    /** The settings with their value references replaced: what the preview shows. */
    private effective(): Settings {
        return api().settings.resolveReferences(this.settings, this.values);
    }

    async start(): Promise<void> {
        try {
            const [designs, components, sites] = await Promise.all([
                getJson<{ designs: DialogDesign[] }>(DESIGNS_URL),
                getJson<{ components: Component[] }>(COMPONENTS_URL),
                getJson<{ containers: Container[] }>(SITE_URL).catch(() => ({ containers: [] as Container[] })),
                whenValueContexts()
            ]);
            this.designs = designs.designs || [];
            this.components = components.components || [];
            this.containers = sites.containers || [];
        } catch (err) {
            this.root.innerHTML = unavailable(err as Error);
            return;
        }
        this.components.forEach((c) => {
            if (c.group) {
                (this.groups[c.group] = this.groups[c.group] || []).push(c.resourceType);
            }
        });
        this.main = drawConsole(this.root);
        this.bindPage();
        const params = new URLSearchParams(location.search);
        const first = this.designs.filter((d) => d.id === params.get("design"))[0] || this.designs[0];
        if (first) {
            await this.open(first.id, params.get("conf"));
        } else {
            this.showBlank();
        }
    }

    /** Open a design; `conf` is the configuration the link came from. */
    private async open(id: string, conf: string | null = null): Promise<void> {
        if (this.dirty() && !w.confirm("Discard the changes to “" + this.design!.title + "”?")) {
            return;
        }
        const token = ++this.openToken;
        try {
            const payload = await getJson<SettingsPayload>(this.configUrl(id));
            if (token !== this.openToken) {
                return; // another one was opened meanwhile
            }
            this.setPayload(payload);
            // the configuration the link came from, else the first one that uses the design
            const site = this.containers.filter((c) => c.path === conf)[0] || this.design!.usedBy[0];
            await this.useValuesOf(site ? site.path : null);
            if (token !== this.openToken) {
                return;
            }
        } catch (err) {
            notify((err as Error).message, "error");
            this.drawSide();
            return;
        }
        history.replaceState(null, "", location.pathname + "?design=" + encodeURIComponent(id));
        this.build();
        this.updateDirty();
        this.drawSide();
    }

    private setPayload(payload: SettingsPayload): void {
        const design = payload.design!;
        this.design = design;
        this.settings = api().settings.withDefaults(payload.settings, true);
        this.saved = JSON.stringify(this.settings);
        this.designs = this.designs.filter((d) => d.id !== design.id).concat(design)
            .sort((a, b) => a.title.localeCompare(b.title));
    }

    private showBlank(): void {
        this.design = null;
        history.replaceState(null, "", location.pathname);
        this.drawSide();
        drawBlank(this.main, "Dialog designs", "A dialog design holds the colours, spacing, features and component rules of the " +
            "component dialogs. Create one here, then choose it for a site in the Configuration Browser.",
            "Create a dialog design", () => this.create());
    }

    private drawSide(): void {
        drawSidePanel(this.root, {
            title: "Dialog designs",
            items: this.designs.map((d) => ({
                id: d.id,
                title: d.title,
                note: d.id + " · " + (d.usedBy.length ? "used by " + d.usedBy.length + " site" + (d.usedBy.length === 1 ? "" : "s") : "not used yet")
            })),
            active: this.design && this.design.id,
            empty: "No dialog designs yet.",
            add: "New dialog design"
        }, { open: (id) => this.open(id), add: () => this.create() });
    }

    private create(): void {
        askName("New dialog design", "Create", "", async (title) => {
            const created = (await postForm<SettingsPayload>(DESIGNS_URL, new URLSearchParams({ action: "create", title }))).design!;
            this.designs.push(created);
            this.drawSide(); // listed even when the open one is kept because of its changes
            await this.open(created.id);
        });
    }

    // ------------------------------------------------------------------ markup

    private build(): void {
        const s = this.settings;
        const section = (id: string, title: string, intro: string, body: string) =>
            "<section class='twu-Config-section' id='twu-config-" + id + "'><h2 class='twu-Config-heading'>" + esc(title) + "</h2>" +
            (intro ? "<p class='twu-Config-intro'>" + esc(intro) + "</p>" : "") + body + "</section>";

        const general =
            this.switchRow("enabled", "Use Touch UI + Plus dialogs",
                "When off, sites with this design show AEM's standard dialogs for every component.") +
            FEATURES.map(([key, label, help]) => this.switchRow(key, label, help)).join("");

        const S = api().settings;
        const colorField = (key: string, label: string, value: unknown, placeholder: unknown) =>
            "<label class='twu-Config-field'><span class='twu-Config-label'>" + esc(label) + "</span>" +
            "<span class='twu-Config-color' data-twu-tokens-replace><input type='color' data-color='" + key + "' value='" +
            esc(this.hex(String(value === "" ? placeholder : value))) + "' aria-label='" + esc(label) + " picker'>" +
            "<input is='coral-textfield' class='twu-Config-colorText' data-key='" + key + "' value='" + esc(value) + "'" +
            " placeholder='" + esc(placeholder) + "' aria-label='" + esc(label) + "'></span></label>";
        const sizeField = (key: string, label: string, value: unknown, placeholder: unknown) =>
            "<label class='twu-Config-field'><span class='twu-Config-label'>" + esc(label) + "</span>" +
            "<span class='twu-Config-size' data-twu-tokens-replace><input is='coral-textfield' inputmode='decimal' data-key='" + key + "'" +
            " value='" + esc(value) + "' placeholder='" + esc(placeholder) + "' aria-label='" + esc(label) + "'><span>px</span></span></label>";
        const grid = (fields: string[]) => "<div class='twu-Config-grid'>" + fields.join("") + "</div>";

        const accordion = (part: Part, title: string, intro: string, body: string, open: boolean) =>
            "<div class='twu-Config-acc" + (open ? " is-open" : "") + "' data-part='" + part + "'>" +
            "<button type='button' class='twu-Config-accHead' aria-expanded='" + open + "' aria-controls='twu-config-acc-" + part + "'>" +
            "<span class='twu-Config-accTitle'>" + esc(title) + "</span><span class='twu-Config-accCount'></span>" +
            "<coral-icon icon='chevronDown' size='XS' class='twu-Config-accChevron'></coral-icon></button>" +
            "<div class='twu-Config-accBody' id='twu-config-acc-" + part + "'" + (open ? "" : " hidden") + ">" +
            "<p class='twu-Config-intro'>" + esc(intro) + "</p>" + body + "</div></div>";

        const whole = accordion("dialog", "Whole dialog",
            "The defaults every section starts from. Leave a field empty for the built-in default.",
            "<h3 class='twu-Config-subheading'>Colours</h3>" +
            grid(COLORS.map(([key, label]) => colorField(key, label, s[key], S.defaults[key]))) +
            "<h3 class='twu-Config-subheading'>Spacing and size</h3>" +
            grid(SIZES.map(([key, label]) => sizeField(key, label, s[key], S.defaults[key]))), true);

        const sections = (Object.keys(SECTIONS) as SectionId[]).map((id) => {
            const info = SECTIONS[id];
            const colorLabels = Object.assign({}, ...COLORS.map(([k, l]) => ({ [k]: l })), info.colors);
            const colorFields = S.sections.colors.map((c) => {
                const key = S.sections.key(id, c);
                return colorField(key, colorLabels[c], s[key], S.sections.inherited(s, id, c));
            });
            const sizeFields = Object.keys(S.sections.sizes[id]).map((k) => {
                const key = S.sections.key(id, k as any);
                return sizeField(key, info.sizes[k], s[key], S.sections.inherited(s, id, k as any));
            });
            return accordion(id, info.title, info.intro + " Empty fields show the value they follow.",
                "<div class='twu-Config-accTools'><button is='coral-button' variant='quiet' size='S' icon='revert' type='button'" +
                " class='twu-Config-clear' data-clear='" + id + "'>Clear this section</button></div>" +
                "<h3 class='twu-Config-subheading'>Colours</h3>" + grid(colorFields) +
                "<h3 class='twu-Config-subheading'>Spacing</h3>" + grid(sizeFields), false);
        }).join("");
        const appearance = "<div class='twu-Config-accordions'>" + whole + sections + "</div>";

        const groupNames = Object.keys(this.groups).sort();
        const list = ([key, label, help]: [ListKey, string, string]) => {
            const options = key.indexOf("Groups") > 0
                ? groupNames.map((g) => [g, g + " (" + this.groups[g].length + ")"])
                : this.components.map((c) => [c.resourceType, c.title + " - " + c.resourceType]);
            (s[key] as string[]).forEach((v) => {
                if (!options.some((o) => o[0] === v)) {
                    options.push([v, v]);
                }
            });
            return "<div class='twu-Config-field twu-Config-field--wide'><span class='twu-Config-label'>" + esc(label) + "</span>" +
                // groups come from the components; types may also be prefixes, so they are typed freely
                "<coral-autocomplete multiple" + (key.indexOf("Groups") > 0 ? " forceselection" : "") +
                " match='contains' data-list='" + key + "' placeholder='" +
                (key.indexOf("Groups") > 0 ? "Choose groups" : "Type a resource type or prefix") + "'>" +
                options.map(([value, text]) => "<coral-autocomplete-item value='" + esc(value) + "'" +
                    ((s[key] as string[]).indexOf(value) >= 0 ? " selected" : "") + ">" + esc(text) + "</coral-autocomplete-item>").join("") +
                "</coral-autocomplete><span class='twu-Config-help'>" + esc(help) + "</span></div>";
        };
        const rules =
            "<h3 class='twu-Config-subheading'>Include</h3>" + list(LISTS[0]) + list(LISTS[1]) +
            "<h3 class='twu-Config-subheading'>Exclude</h3>" + list(LISTS[2]) + list(LISTS[3]) +
            "<div class='twu-Config-matches'><div class='twu-Config-matchSummary'></div>" +
            "<input is='coral-textfield' type='search' class='twu-Config-matchFilter' placeholder='Filter components' aria-label='Filter components'>" +
            "<div class='twu-Config-matchList'></div></div>";

        const previewOptions = "<coral-select-item value='" + SAMPLE + "'" + (this.preview === SAMPLE ? " selected" : "") + ">Sample dialog</coral-select-item>" +
            this.components.filter((c) => c.hasDialog)
                .sort((a, b) => a.title.localeCompare(b.title))
                .map((c) => "<coral-select-item value='" + esc(c.resourceType) + "'" + (this.preview === c.resourceType ? " selected" : "") + ">" + esc(c.title + " - " + c.resourceType) +
                    "</coral-select-item>").join("");

        this.main.innerHTML = this.header() +
            "<div class='twu-Config'>" +
            "<div class='twu-Config-form'" + (this.conf ? "" : " data-twu-values='off'") + ">" +
            this.valuesBar() +
            section("general", "General", "", general) +
            section("appearance", "Colours and spacing", "Each part of the dialog has its own colours and spacing. " +
                "Hover the preview to see the parts; right-click one to open its settings.", appearance) +
            section("components", "Components", "Which component dialogs the page editor renders with Touch UI + Plus. " +
                "Groups come from each component's componentGroup.", rules) +
            "</div>" +
            "<div class='twu-Config-preview'>" +
            "<div class='twu-Config-previewBar'><span class='twu-Config-previewTitle'>Live preview</span>" +
            "<coral-select class='twu-Config-previewSelect' placeholder='Preview dialog'>" + previewOptions + "</coral-select>" +
            "<span class='twu-Config-previewState'></span></div>" +
            "<div class='twu-Config-stageWrap'><div class='twu-Config-stage'></div>" +
            "<div class='twu-Config-overlays' aria-hidden='true'><div class='twu-Config-hover' hidden>" +
            "<span class='twu-Config-hoverLabel'></span></div></div></div>" +
            "</div></div>";

        this.stage = this.root.querySelector(".twu-Config-stage") as HTMLElement;
        this.overlays = this.root.querySelector(".twu-Config-overlays") as HTMLElement;
        this.bindForm();
        this.bindSections();
        this.guardPreview();
        this.bindPreviewParts();
        this.bindHeader();
        this.bindValuesBar();
        this.refreshSections();
        this.refreshReferences();
        api().settings.applyTheme(this.effective());
        this.updateMatches();
        this.renderPreview();
        new ResizeObserver(() => this.fitPreview()).observe(this.stage);
    }

    /** The design's name, where it is used, and its actions. */
    private header(): string {
        const d = this.design!;
        const link = (path: string, text: string) => "<a href='" + esc(CONF_BROWSER + path) + "' target='_blank'>" + esc(text) + "</a>";
        return headerHtml(esc(d.title),
            (d.usedBy.length
                ? "Used by " + d.usedBy.map((c) => link(c.path, c.title)).join(", ")
                : "No site uses this design yet: choose it in the site's <a href='" + CONF_LIST + "' target='_blank'>configuration</a> properties") +
            (d.modified ? " · saved " + esc(new Date(d.modified).toLocaleString()) + (d.modifiedBy ? " by " + esc(d.modifiedBy) : "") : ""),
            "<button is='coral-button' type='button' variant='primary' icon='saveFloppy' data-action='save'>Save</button>" +
            "<button is='coral-button' type='button' icon='rename' data-action='rename'>Rename</button>" +
            "<button is='coral-button' type='button' variant='quiet' icon='revert' data-action='reset'>Reset to defaults</button>" +
            "<button is='coral-button' type='button' variant='quiet' icon='delete' data-action='delete'>Delete</button>");
    }

    private bindHeader(): void {
        const actions: Record<string, () => void> = {
            save: () => this.save(),
            rename: () => this.rename(),
            reset: () => this.confirmReset(),
            delete: () => this.confirmDelete()
        };
        this.main.querySelectorAll<HTMLElement>(".twu-Console-head [data-action]").forEach((button) =>
            button.addEventListener("click", actions[button.dataset.action!]));
    }

    /** The name, site or date changed: draw the header again (the form keeps what is typed). */
    private refreshHeader(): void {
        this.main.querySelector(".twu-Console-head")!.outerHTML = this.header();
        this.bindHeader();
        this.updateDirty();
    }

    /** Which site's values the references show. */
    private valuesBar(): string {
        if (!valueContexts() || !this.containers.length) {
            return "";
        }
        const options = "<coral-select-item value=''" + (this.conf ? "" : " selected") + ">No site</coral-select-item>" +
            this.containers.map((c) => "<coral-select-item value='" + esc(c.path) + "'" + (c.path === this.conf ? " selected" : "") + ">" +
                esc((c.title || c.path) + " - " + c.path) + "</coral-select-item>").join("");
        const help = !this.conf ? "Colours and sizes may be value references; each site's pages fill in their own values. Choose a site to insert and preview them."
            : this.sources.length ? "Right-click a colour or size field to insert a value from: " + this.sources.join(", ") + "."
                : "This site has no values to insert.";
        return "<div class='twu-Config-scope'><label class='twu-Config-scopeLabel twu-Config-values'>Preview values from" +
            "<coral-select class='twu-Config-scopeSelect' aria-label='Preview values from'>" + options + "</coral-select></label>" +
            "<p class='twu-Config-help'>" + esc(help) + "</p></div>";
    }

    private bindValuesBar(): void {
        const select = this.root.querySelector<HTMLElement>(".twu-Config-scopeSelect");
        select?.addEventListener("change", async () => {
            const value = (select as any).value || null;
            if (value !== this.conf) {
                await this.useValuesOf(value);
                this.build();
                this.updateDirty();
            }
        });
    }

    /** Take the values of references from a configuration (null: from none). */
    private async useValuesOf(conf: string | null): Promise<void> {
        this.conf = conf;
        this.values = {};
        this.sources = [];
        this.root.setAttribute("data-twu-tokens", conf || "on");
        const vc = valueContexts();
        if (vc && conf) {
            const contexts = await vc.contexts.list(conf);
            this.sources = contexts.filter((c) => c.active).map((c) => c.title);
        }
        await this.loadValues();
    }

    /** The values of the references the settings hold, for the chosen configuration (none without one). */
    private loadValues(): Promise<void> {
        const refs = settingsReferences(this.settings).filter((r) => !(r in this.values));
        const vc = valueContexts();
        if (!vc || !this.conf || !refs.length) {
            return Promise.resolve();
        }
        return vc.contexts.resolve(this.conf, refs).then((v) => { Object.assign(this.values, v); });
    }

    /**
     * The values of colours and sizes that are references. With a site's configuration chosen
     * they show in the field itself (value contexts' overlay: the value as a link to its source);
     * without one a note says the value comes from each site.
     */
    private refreshReferences(): void {
        this.root.querySelectorAll<HTMLInputElement>(".twu-Config-form input[data-key]").forEach((input) => {
            const vc = valueContexts();
            if (this.conf && vc) {
                vc.menu.showValues(input);
                return;
            }
            const field = input.closest(".twu-Config-field");
            let note = field ? field.querySelector<HTMLElement>(".twu-Config-ref") : null;
            if (!parseReferences(input.value).length) {
                note?.remove();
                return;
            }
            if (!note && field) {
                note = document.createElement("span");
                note.className = "twu-Config-ref";
                note.textContent = vc ? "Resolved per site" : "Not resolved: value contexts are not installed";
                field.appendChild(note);
            }
        });
    }

    private switchRow(key: keyof Settings, label: string, help: string): string {
        return "<div class='twu-Config-switch'><coral-switch data-switch='" + key + "'" + (this.settings[key] ? " checked" : "") +
            " aria-label='" + esc(label) + "'></coral-switch><div><div class='twu-Config-label'>" + esc(label) + "</div>" +
            "<div class='twu-Config-help'>" + esc(help) + "</div></div></div>";
    }

    /** #rgb / #rrggbb for the colour picker (it cannot show rgba() or 8-digit hex). */
    private hex(value: string): string {
        let v = String(value || "").trim();
        if (isReference(v)) {
            v = replaceReferences(v, this.values).trim();
        }
        if (/^#[0-9a-f]{6}$/i.test(v)) {
            return v;
        }
        if (/^#[0-9a-f]{3}$/i.test(v)) {
            return "#" + v.slice(1).split("").map((c) => c + c).join("");
        }
        if (/^#[0-9a-f]{8}$/i.test(v)) {
            return v.slice(0, 7);
        }
        return "#000000";
    }

    // ------------------------------------------------------------------ form

    private bindForm(): void {
        const root = this.root;
        root.querySelectorAll<HTMLElement>("[data-switch]").forEach((el) => {
            el.addEventListener("change", () => {
                const key = el.getAttribute("data-switch") as keyof Settings;
                (this.settings as any)[key] = !!(el as any).checked;
                this.changed(key === "enabled" ? "rules" : "features");
            });
        });
        root.querySelectorAll<HTMLInputElement>("input[data-color]").forEach((picker) => {
            picker.addEventListener("input", () => {
                const key = picker.getAttribute("data-color")!;
                const text = root.querySelector<HTMLInputElement>("input[data-key='" + key + "']")!;
                text.value = picker.value;
                this.setValue(key as keyof ThemeSettings, picker.value, text);
            });
        });
        root.querySelectorAll<HTMLInputElement>("input[data-key]").forEach((input) => {
            input.addEventListener("input", () => {
                const key = input.getAttribute("data-key") as keyof ThemeSettings;
                this.setValue(key, input.value, input);
                const picker = root.querySelector<HTMLInputElement>("input[data-color='" + key + "']");
                const text: string = input.value;
                if (picker && input.value.trim() && (isReference(text) ||
                    api().settings.withDefaults({ [key]: input.value } as any)[key] === input.value.trim())) {
                    picker.value = this.hex(input.value);
                }
            });
        });
        root.querySelectorAll<HTMLElement>("coral-autocomplete[data-list]").forEach((el) => {
            el.addEventListener("change", () => {
                const key = el.getAttribute("data-list") as ListKey;
                const values = ((el as any).values || []) as string[];
                this.settings[key] = values.map((v) => String(v).trim().replace(/^\/(apps|libs)\//, "")).filter(Boolean);
                this.changed("rules");
            });
        });
        const filter = root.querySelector<HTMLInputElement>(".twu-Config-matchFilter")!;
        filter.addEventListener("input", () => this.updateMatches());
        const select = root.querySelector<HTMLElement>(".twu-Config-previewSelect")!;
        select.addEventListener("change", () => {
            this.preview = (select as any).value || SAMPLE;
            this.renderPreview();
        });
    }

    /** A colour or size typed in: empty means the default, an invalid value is marked and not applied. */
    private setValue(key: keyof Settings, raw: string, input: HTMLInputElement): void {
        const value = raw.trim();
        const S = api().settings;
        const def = (S.defaults as any)[key];
        const size = S.kindOf(key) === "size";
        const reference = isReference(value);
        const parsed = reference ? value : (S.withDefaults({ [key]: value } as any) as any)[key];
        const valid = value === "" || reference || (size ? /^\d+(\.\d+)?(px)?$/.test(value) : parsed === value);
        input.classList.toggle("is-invalid", !valid);
        if (!valid) {
            return;
        }
        (this.settings as any)[key] = value === "" ? def : parsed;
        this.changed("theme");
    }

    private changed(what: "theme" | "features" | "rules"): void {
        api().settings.applyTheme(this.effective());
        if (this.conf && settingsReferences(this.settings).some((r) => !(r in this.values))) {
            // a reference just inserted or typed: its value, then the preview again
            this.loadValues().then(() => api().settings.applyTheme(this.effective()));
        }
        this.refreshSections();
        this.refreshReferences();
        if (what === "features") {
            this.renderPreview();
        } else if (what === "rules") {
            this.updateMatches();
            this.updatePreviewState();
        } else {
            this.fitPreview();
        }
        this.updateDirty();
    }

    private dirty(): boolean {
        return !!this.design && JSON.stringify(this.settings) !== this.saved;
    }

    private updateDirty(): void {
        showUnsaved(this.root, this.dirty());
    }

    // ------------------------------------------------------------------ sections (accordions)

    private lastPulsed: Element | null = null;

    private bindSections(): void {
        this.root.querySelectorAll<HTMLElement>(".twu-Config-acc").forEach((acc) => {
            acc.querySelector(".twu-Config-accHead")!.addEventListener("click", () =>
                this.toggleSection(acc, !acc.classList.contains("is-open")));
            // a field in a section shows where that section is in the preview
            acc.addEventListener("focusin", (e) => {
                const field = (e.target as Element).closest(".twu-Config-field");
                if (field && field !== this.lastPulsed) {
                    this.lastPulsed = field;
                    const key = field.querySelector("[data-key]")?.getAttribute("data-key") || "";
                    const part = acc.getAttribute("data-part") as Part;
                    // a section field's own name: "multifieldPaddingY" -> "paddingY"
                    const name = part === "dialog" ? key : key.charAt(part.length).toLowerCase() + key.slice(part.length + 1);
                    this.pulse(part, name);
                }
            });
            acc.addEventListener("focusout", (e) => {
                if (!acc.contains(e.relatedTarget as Node)) {
                    this.lastPulsed = null;
                }
            });
        });
        this.root.querySelectorAll<HTMLElement>("[data-clear]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const id = btn.getAttribute("data-clear") as SectionId;
                this.sectionKeys(id).forEach((key) => {
                    (this.settings as any)[key] = "";
                    const input = this.root.querySelector<HTMLInputElement>("input[data-key='" + key + "']");
                    if (input) {
                        input.value = "";
                        input.classList.remove("is-invalid");
                    }
                });
                this.changed("theme");
                this.pulse(id);
            });
        });
    }

    private sectionKeys(id: SectionId): string[] {
        const S = api().settings;
        return S.sections.colors.map((c) => S.sections.key(id, c) as string)
            .concat(Object.keys(S.sections.sizes[id]).map((k) => S.sections.key(id, k as any) as string));
    }

    private toggleSection(acc: Element, open: boolean): void {
        acc.classList.toggle("is-open", open);
        acc.querySelector(".twu-Config-accHead")!.setAttribute("aria-expanded", String(open));
        (acc.querySelector(".twu-Config-accBody") as HTMLElement).hidden = !open;
    }

    /** Open a section's settings, bring them into view and flash them. */
    private revealSection(part: Part): void {
        const acc = this.root.querySelector<HTMLElement>(".twu-Config-acc[data-part='" + part + "']");
        if (!acc) {
            return;
        }
        this.toggleSection(acc, true);
        acc.scrollIntoView({ behavior: "smooth", block: "start" });
        acc.classList.remove("is-flash");
        void acc.offsetWidth; // restart the animation
        acc.classList.add("is-flash");
        window.setTimeout(() => acc.classList.remove("is-flash"), 2200);
    }

    /** Empty section fields show (and pick) the value they follow; each header counts the values set. */
    private refreshSections(): void {
        const S = api().settings;
        const s = this.settings;
        const resolved = this.effective();
        (Object.keys(SECTIONS) as SectionId[]).forEach((id) => {
            let set = 0;
            this.sectionKeys(id).forEach((key) => {
                const name = key.charAt(id.length).toLowerCase() + key.slice(id.length + 1);
                const own = (s as any)[key];
                if (own !== "") {
                    set++;
                }
                const inherited = S.sections.inherited(resolved, id, name as any);
                const input = this.root.querySelector<HTMLInputElement>("input[data-key='" + key + "']");
                if (input) {
                    input.placeholder = String(inherited);
                }
                const picker = this.root.querySelector<HTMLInputElement>("input[data-color='" + key + "']");
                if (picker && own === "") {
                    picker.value = this.hex(String(inherited));
                }
            });
            const count = this.root.querySelector(".twu-Config-acc[data-part='" + id + "'] .twu-Config-accCount");
            if (count) {
                count.textContent = set ? set + " set" : "";
            }
        });
    }

    // ------------------------------------------------------------------ preview parts: hover, right-click, pulse

    private previewForm(): HTMLElement | null {
        return this.stage.querySelector<HTMLElement>("form.cq-dialog");
    }

    /** The part of the preview an element belongs to, and the element that outlines it. */
    private partAt(target: Element | null): { part: Part; el: Element } | null {
        const form = this.previewForm();
        if (!target || !form || !form.contains(target)) {
            return null;
        }
        const scopes = api().settings.sections.scopes;
        const within = (id: SectionId) => target.closest(scopes[id].map((sel) => "form.cq-dialog " + sel).join(", "));
        const multifield = target.closest("coral-multifield");
        if (multifield) {
            return { part: "multifield", el: multifield };
        }
        if (within("header")) {
            return { part: "header", el: form.querySelector(":scope > ._coral-Dialog-header") || form };
        }
        const sidebar = within("sidebar");
        if (sidebar) {
            return { part: "sidebar", el: sidebar };
        }
        const card = target.closest(CARD_SELECTOR);
        if (card && form.contains(card)) {
            return { part: "cards", el: card };
        }
        const cards = within("cards");
        if (cards) {
            return { part: "cards", el: cards };
        }
        return { part: "dialog", el: form };
    }

    private bindPreviewParts(): void {
        let frame = 0;
        let lastTarget: Element | null = null;
        const update = () => {
            frame = 0;
            this.hovered = this.partAt(lastTarget);
            this.drawHover();
        };
        this.stage.addEventListener("mousemove", (e) => {
            lastTarget = e.target as Element;
            if (!frame) {
                frame = requestAnimationFrame(update);
            }
        });
        this.stage.addEventListener("mouseleave", () => {
            lastTarget = null;
            this.hovered = null;
            this.drawHover();
        });
        // the dialog's panels scroll on their own: keep the outline on its element
        this.stage.addEventListener("scroll", () => this.drawHover(), true);
        this.stage.addEventListener("contextmenu", (e) => {
            const hit = this.partAt(e.target as Element);
            if (!hit) {
                return;
            }
            e.preventDefault();
            this.revealSection(hit.part);
        });
    }

    /** A box over an element of the preview, in the overlay layer's coordinates (null when out of view). */
    private boxOf(el: Element): Box | null {
        const r = el.getBoundingClientRect();
        const layer = this.overlays.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom < layer.top || r.top > layer.bottom || r.right < layer.left || r.left > layer.right) {
            return null;
        }
        return { left: r.left - layer.left, top: r.top - layer.top, width: r.width, height: r.height };
    }

    private place(node: HTMLElement, box: Box): void {
        node.style.left = box.left + "px";
        node.style.top = box.top + "px";
        node.style.width = box.width + "px";
        node.style.height = box.height + "px";
    }

    private drawHover(): void {
        const hover = this.overlays.querySelector<HTMLElement>(".twu-Config-hover")!;
        const hit = this.hovered;
        const box = hit && hit.el.isConnected ? this.boxOf(hit.el) : null;
        if (!hit || !box) {
            hover.hidden = true;
            return;
        }
        hover.hidden = false;
        hover.setAttribute("data-part", hit.part);
        hover.querySelector(".twu-Config-hoverLabel")!.textContent =
            (hit.part === "dialog" ? "Whole dialog" : SECTIONS[hit.part].short) + " · right-click to edit";
        this.place(hover, box);
    }

    /** Elements of the preview form ("" or ":form" is the form itself). */
    private find(selector: string): Element[] {
        const form = this.previewForm();
        if (!form || !selector) {
            return [];
        }
        return selector === FORM ? [form] : Array.from(form.querySelectorAll(selector));
    }

    private isShown(el: Element): boolean {
        return el.getClientRects().length > 0;
    }

    /**
     * Pulse what a setting changes, once, so it can be found without covering it: a width marks
     * both sides, a height the top and bottom, a radius the corners, padding and gaps the space
     * they make, and a colour the elements painted with it. Elements only on another tab (a
     * multifield, say) bring that tab up first.
     */
    private pulse(part: Part, key = "", switchTabs = true): void {
        let groups = pulseTargets(part, key).map((t) => ({ shape: t.shape, els: this.find(t.sel) }));
        if (!groups.some((g) => g.els.length)) {
            groups = [{ shape: "box" as Shape, els: this.find(PART_ELEMENT[part]) }];
        }
        const all = groups.reduce((list, g) => list.concat(g.els), [] as Element[]);
        const shown = all.filter((el) => this.isShown(el));
        if (!shown.length) {
            if (switchTabs && all.length && this.showPanelOf(all[0])) {
                window.setTimeout(() => this.pulse(part, key, false), 80);
            }
            return;
        }
        if (!shown.some((el) => this.boxOf(el))) {
            shown[0].scrollIntoView({ block: "nearest" });
        }
        let count = 0;
        groups.forEach((g) => g.els.forEach((el) => {
            // gaps are measured between the children: their container may have no size of its own
            const box = count < MAX_MARKED && this.isShown(el) ? this.boxOf(el) || (g.shape === "gap" ? this.rel(el) : null) : null;
            if (box) {
                count++;
                this.mark(el, box, g.shape, part);
            }
        }));
    }

    /** An element's box in the overlay layer's coordinates, in view or not. */
    private rel(el: Element): Box {
        const r = el.getBoundingClientRect();
        const layer = this.overlays.getBoundingClientRect();
        return { left: r.left - layer.left, top: r.top - layer.top, width: r.width, height: r.height };
    }

    /** Draw the marks of one shape on an element. */
    private mark(el: Element, box: Box, shape: Shape, part: Part): void {
        const add = (kind: string, b: Box, style?: Partial<CSSStyleDeclaration>) => {
            if (b.width < 1 || b.height < 1) {
                return;
            }
            const node = document.createElement("div");
            node.className = "twu-Config-pulse twu-Config-pulse--" + kind;
            node.setAttribute("data-part", part);
            this.place(node, b);
            Object.assign(node.style, style || {});
            node.addEventListener("animationend", () => node.remove());
            this.overlays.appendChild(node);
            window.setTimeout(() => node.remove(), 2200);
        };
        const cs = getComputedStyle(el);
        const px = (v: string) => Math.max(3, parseFloat(v) || 0);
        const { left, top, width, height } = box;
        const right = left + width;
        const bottom = top + height;
        const T = 4; // bar thickness
        const G = 3; // distance of a bar from the element
        switch (shape) {
            case "x":
                add("bar", { left: left - G - T, top, width: T, height });
                add("bar", { left: right + G, top, width: T, height });
                break;
            case "y":
                add("bar", { left, top: top - G - T, width, height: T });
                add("bar", { left, top: bottom + G, width, height: T });
                break;
            case "corners": {
                const s = Math.max(8, Math.min(18, width / 2, height / 2));
                const corner = (name: string, x: number, y: number, radius: string) =>
                    add("corner twu-Config-pulse--" + name, { left: x, top: y, width: s, height: s }, { borderRadius: radius });
                corner("tl", left, top, cs.borderTopLeftRadius + " 0 0 0");
                corner("tr", right - s, top, "0 " + cs.borderTopRightRadius + " 0 0");
                corner("br", right - s, bottom - s, "0 0 " + cs.borderBottomRightRadius + " 0");
                corner("bl", left, bottom - s, "0 0 0 " + cs.borderBottomLeftRadius);
                break;
            }
            case "pad":
            case "pad-x":
            case "pad-y":
            case "pad-left": {
                const l = px(cs.paddingLeft);
                const r = px(cs.paddingRight);
                const t = px(cs.paddingTop);
                const b = px(cs.paddingBottom);
                if (shape !== "pad-y") {
                    add("band", { left, top, width: l, height });
                }
                if (shape === "pad-x" || shape === "pad") {
                    add("band", { left: right - r, top, width: r, height });
                }
                if (shape === "pad-y" || shape === "pad") {
                    add("band", { left, top, width, height: t });
                    add("band", { left, top: bottom - b, width, height: b });
                }
                break;
            }
            case "to-right": {
                // the space between an element and the right edge of the dialog
                const form = this.previewForm();
                const edge = form ? this.rel(form).left + this.rel(form).width : right;
                add("band", { left: right, top, width: edge - right, height });
                break;
            }
            case "gap": {
                const kids = Array.from(el.children).filter((c) => this.isShown(c) && getComputedStyle(c).position !== "absolute");
                for (let i = 1; i < kids.length; i++) {
                    const a = this.rel(kids[i - 1]);
                    const b = this.rel(kids[i]);
                    if (b.top >= a.top + a.height - 1) {
                        const l = Math.min(a.left, b.left);
                        add("band", { left: l, top: a.top + a.height, width: Math.max(a.left + a.width, b.left + b.width) - l,
                            height: b.top - (a.top + a.height) });
                    } else if (b.left >= a.left + a.width - 1) {
                        const t = Math.min(a.top, b.top);
                        add("band", { left: a.left + a.width, top: t, width: b.left - (a.left + a.width),
                            height: Math.max(a.top + a.height, b.top + b.height) - t });
                    }
                }
                break;
            }
            case "edge-bottom":
                add("edge", { left, top: bottom - 3, width, height: 3 });
                break;
            case "edge-right":
                add("edge", { left: right - 3, top, width: 3, height });
                break;
            case "edge-left":
                add("edge", { left, top, width: 4, height });
                break;
            default:
                add("ring", box);
        }
    }

    /** Select the tabs (outer ones too) that show an element's panel. True when a tab was switched. */
    private showPanelOf(el: Element): boolean {
        let switched = false;
        let panel = el.closest("coral-panel");
        while (panel) {
            const stack = panel.parentElement;
            const tabview = stack && stack.parentElement && stack.parentElement.tagName === "CORAL-TABVIEW" ? stack.parentElement : null;
            if (tabview && stack) {
                const index = Array.from(stack.children).filter((c) => c.tagName === "CORAL-PANEL").indexOf(panel);
                const tab = tabview.querySelectorAll(":scope > coral-tablist > coral-tab")[index] as any;
                if (tab && !tab.selected) {
                    tab.selected = true;
                    switched = true;
                }
            }
            panel = (tabview || panel).parentElement ? (tabview || panel).parentElement!.closest("coral-panel") : null;
        }
        return switched;
    }

    // ------------------------------------------------------------------ component rules

    private rules(): { enabledResourceTypes: string[]; disabledResourceTypes: string[] } {
        return api().settings.editorRules(this.settings, this.groups);
    }

    private isEnabledFor(type: string): boolean {
        const r = this.rules();
        return this.settings.enabled && r.enabledResourceTypes.some((rule) => matchesRule(type, rule)) &&
            !r.disabledResourceTypes.some((rule) => matchesRule(type, rule));
    }

    private updateMatches(): void {
        const withDialog = this.components.filter((c) => c.hasDialog);
        const on = withDialog.filter((c) => this.isEnabledFor(c.resourceType));
        const summary = this.root.querySelector(".twu-Config-matchSummary")!;
        summary.innerHTML = this.settings.enabled
            ? "<strong>" + on.length + "</strong> of " + withDialog.length + " components with a dialog use Touch UI + Plus."
            : "Switched off: every component uses AEM's standard dialog.";

        const filter = (this.root.querySelector<HTMLInputElement>(".twu-Config-matchFilter")!.value || "").toLowerCase();
        const rows = withDialog
            .filter((c) => !filter || (c.title + " " + c.resourceType + " " + (c.group || "")).toLowerCase().indexOf(filter) >= 0)
            .map((c) => {
                const enabled = this.isEnabledFor(c.resourceType);
                return "<tr><td><div class='twu-Config-compTitle'>" + esc(c.title) + "</div><div class='twu-Config-compType'>" +
                    esc(c.resourceType) + "</div></td><td>" + esc(c.group || "") + "</td><td><span class='twu-Config-badge" +
                    (enabled ? " is-on" : "") + "'>" + (enabled ? "Touch UI + Plus" : "Standard") + "</span></td></tr>";
            });
        this.root.querySelector(".twu-Config-matchList")!.innerHTML = rows.length
            ? "<table class='twu-Config-table'><thead><tr><th>Component</th><th>Group</th><th>Dialog</th></tr></thead><tbody>" +
                rows.join("") + "</tbody></table>"
            : "<p class='twu-Config-help'>No components found under /apps.</p>";
    }

    // ------------------------------------------------------------------ preview

    /** Keep the preview's buttons from acting on the page (Cancel would leave it, Done would submit). */
    private guardPreview(): void {
        this.stage.addEventListener("click", (e) => {
            const target = e.target as Element;
            if (target.closest(".cq-dialog-cancel, .cq-dialog-submit, .cq-dialog-help, .cq-dialog-layouttoggle")) {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);
        this.stage.addEventListener("submit", (e) => e.preventDefault(), true);
        this.stage.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && (e.target as Element).matches("input:not([type=search])")) {
                e.preventDefault();
            }
        }, true);
    }

    private async renderPreview(): Promise<void> {
        const token = ++this.renderToken;
        const TWU = api();
        TWU.config.navTabs = this.settings.navTabs;
        TWU.config.search = this.settings.search;
        TWU.config.resizable = this.settings.resizable;
        this.updatePreviewState();

        let html: string;
        try {
            if (this.preview === SAMPLE) {
                html = await TWU.renderDialogFromJson(clone(previewDialog) as DialogNode, clone(previewContent), {
                    dialogPath: "/apps/touch-ui-plus/dialog-ui/preview/cq:dialog",
                    contentPath: PREVIEW_CONTENT,
                    resourceType: PREVIEW_TYPE
                });
            } else {
                const type = this.preview;
                const dialogPath = "/mnt/override/apps/" + type + "/_cq_dialog";
                this.stage.classList.add("is-loading");
                const dialog = await TWU.data.loadDialog(dialogPath, PREVIEW_CONTENT, type);
                html = await TWU.renderDialogFromJson(clone(dialog), {}, { dialogPath, contentPath: PREVIEW_CONTENT, resourceType: type });
            }
        } catch (err) {
            if (token === this.renderToken) {
                const serverOnly = err instanceof TWU.UnresolvedConditionError;
                this.stage.classList.remove("is-loading");
                this.stage.innerHTML = "<div class='twu-Config-previewMessage'>" + (serverOnly
                    ? "This dialog has a render condition only the server can decide, so the editor shows AEM's standard dialog for it."
                    : "The preview could not be rendered: " + esc((err as Error).message || err)) + "</div>";
            }
            return;
        }
        if (token === this.renderToken) {
            this.stage.classList.remove("is-loading");
            this.mount(html);
        }
    }

    /**
     * Put the rendered dialog into the stage the way the page editor shows a floating dialog
     * (Coral's dialog wrapper classes, Cancel/Done in the footer), without opening a real
     * overlay: that would take focus and lock the page's scrolling.
     */
    private mount(html: string): void {
        const TWU = api();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const source = doc.querySelector("coral-dialog");
        const form = source && source.querySelector("form");
        if (!source || !form) {
            this.stage.innerHTML = "<div class='twu-Config-previewMessage'>Nothing to show.</div>";
            return;
        }
        // extraClientlibs of a component dialog
        doc.head.querySelectorAll("script[src], link[rel=stylesheet][href]").forEach((el) => {
            const url = el.getAttribute("src") || el.getAttribute("href")!;
            if (!document.querySelector("script[src='" + url + "'], link[href='" + url + "']")) {
                const copy = document.createElement(el.tagName.toLowerCase());
                Array.from(el.attributes).forEach((a) => copy.setAttribute(a.name, a.value));
                if (copy instanceof HTMLScriptElement) {
                    copy.async = false; // added scripts run in insertion order, dependencies first
                }
                document.head.appendChild(copy);
            }
        });

        const wrapper = document.createElement("div");
        wrapper.className = source.className + " _coral-Dialog-wrapper cq-dialog-floating is-open twu-Config-dialog";

        form.classList.add("_coral-Dialog", "_coral-Dialog--noBackdrop", "is-open");
        form.removeAttribute("action");
        form.removeAttribute("data-foundation-form-ajax");
        form.classList.remove("foundation-form");
        const rt = form.querySelector<HTMLInputElement>("input[name='./sling:resourceType']");
        if (rt) {
            rt.value = PREVIEW_TYPE; // the resize grip remembers sizes under this key, not the component's
        }

        const header = form.querySelector("coral-dialog-header");
        if (header) {
            header.classList.add("_coral-Dialog-title");
            const bar = doc.createElement("div");
            bar.className = "_coral-Dialog-header";
            header.parentNode!.insertBefore(bar, header);
            bar.appendChild(header);
            const actions = header.querySelector(".cq-dialog-actions");
            actions?.querySelectorAll(".cq-dialog-cancel, .cq-dialog-submit").forEach((b) => b.remove());
            actions?.insertAdjacentHTML("beforeend", "<button is='coral-button' icon='fullScreen' variant='minimal' type='button'" +
                " class='cq-dialog-header-action cq-dialog-layouttoggle' title='Toggle Fullscreen'></button>");
        }
        form.querySelector("coral-dialog-content")?.classList.add("_coral-Dialog-content");
        form.insertAdjacentHTML("beforeend", "<coral-dialog-footer class='_coral-Dialog-footer'>" +
            "<button is='coral-button' type='button' variant='default' class='cq-dialog-header-action cq-dialog-cancel' title='Cancel'>Cancel</button>" +
            "<button is='coral-button' type='button' variant='primary' class='cq-dialog-header-action cq-dialog-submit' title='Done'>Done</button>" +
            "</coral-dialog-footer>");
        // parsed again in this document: is="coral-button" / is="coral-textfield" elements are only
        // upgraded when they are created here, not when adopted from the DOMParser document
        wrapper.innerHTML = form.outerHTML;

        try {
            localStorage.removeItem(RESIZE_STORAGE_KEY + "." + PREVIEW_TYPE);
            const sizes = JSON.parse(localStorage.getItem(RESIZE_STORAGE_KEY) || "null");
            if (sizes && sizes[PREVIEW_TYPE]) {
                delete sizes[PREVIEW_TYPE];
                localStorage.setItem(RESIZE_STORAGE_KEY, JSON.stringify(sizes));
            }
        } catch (e) {
            // storage unavailable: nothing remembered either
        }

        this.stage.innerHTML = "";
        this.stage.appendChild(wrapper);
        this.fitPreview();
        const $ = w.jQuery || w.$;
        if ($) {
            $(wrapper).trigger("foundation-contentloaded");
        }
        const mounted = wrapper.querySelector("form") as HTMLFormElement;
        TWU.attachSearch(mounted);
        TWU.attachHeaderLayout(mounted);
        TWU.attachResize(mounted);
    }

    /** The dialog keeps its configured width; its height is capped to the stage, like the editor caps it to the window. */
    private fitPreview(): void {
        const form = this.stage.querySelector<HTMLElement>("form.cq-dialog");
        if (form) {
            const gutter = Math.max(48, window.innerHeight - this.stage.clientHeight + 48);
            form.style.setProperty("--twu-dialog-gutter", gutter + "px");
        }
        const state = this.root.querySelector(".twu-Config-previewState");
        if (state && form) {
            state.setAttribute("data-size", form.offsetWidth + " x " + form.offsetHeight);
        }
    }

    private updatePreviewState(): void {
        const el = this.root.querySelector<HTMLElement>(".twu-Config-previewState");
        if (!el) {
            return;
        }
        let text: string;
        let on = false;
        if (!this.settings.enabled) {
            text = "Switched off: the editor shows AEM's standard dialogs";
        } else if (this.preview === SAMPLE) {
            on = true;
            text = "How Touch UI + Plus dialogs look with these settings";
        } else {
            on = this.isEnabledFor(this.preview);
            text = on ? "This component uses Touch UI + Plus" : "This component uses AEM's standard dialog";
        }
        el.textContent = text;
        el.classList.toggle("is-on", on);
    }

    // ------------------------------------------------------------------ save / reset

    /** What does not depend on the open design; bound once. */
    private bindPage(): void {
        document.getElementById("twu-config-create")?.addEventListener("click", () => this.create());
        document.addEventListener("keydown", (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "s" && this.design) {
                e.preventDefault();
                this.save();
            }
        });
        window.addEventListener("beforeunload", (e) => {
            if (this.dirty()) {
                e.preventDefault();
                e.returnValue = "";
            }
        });
    }

    /** Every setting is sent; one still at its default is sent empty, so it is not stored. */
    private body(): URLSearchParams {
        const defaults = api().settings.defaults as any;
        const body = new URLSearchParams();
        (Object.keys(defaults) as (keyof Settings)[]).forEach((key) => {
            const value = (this.settings as any)[key];
            if (Array.isArray(value)) {
                if (value.length) {
                    value.forEach((v: string) => body.append(key, v));
                } else {
                    body.append(key, "");
                }
            } else {
                body.append(key, value === defaults[key] ? "" : String(value));
            }
        });
        return body;
    }

    private async save(): Promise<void> {
        const invalid = this.root.querySelector(".is-invalid");
        if (invalid) {
            notify("Fix the highlighted value first.", "error");
            (invalid as HTMLElement).focus();
            return;
        }
        try {
            this.setPayload(await postForm<SettingsPayload>(this.configUrl(this.design!.id), this.body()));
            await this.loadValues();
            this.refreshHeader();
            this.drawSide();
            notify("Saved “" + this.design!.title + "”. Editors get it the next time they open the page editor.", "success");
        } catch (err) {
            notify("Could not save: " + (err as Error).message, "error");
        }
    }

    private rename(): void {
        const { id, title: before } = this.design!;
        askName("Rename dialog design", "Rename", before, async (title) => {
            const design = (await postForm<SettingsPayload>(DESIGNS_URL, new URLSearchParams({ action: "rename", design: id, title }))).design!;
            // the settings stay as they are being edited
            this.design = design;
            this.designs = this.designs.map((d) => d.id === id ? design : d).sort((a, b) => a.title.localeCompare(b.title));
            this.refreshHeader();
            this.drawSide();
        });
    }

    private confirmDelete(): void {
        const { id, title } = this.design!;
        this.confirm("Delete dialog design", "Delete “" + title + "”? This cannot be undone.", "Delete", async () => {
            this.designs = (await postForm<{ designs: DialogDesign[] }>(DESIGNS_URL, new URLSearchParams({ action: "delete", design: id }))).designs;
            this.design = null; // nothing left to save
            if (this.designs.length) {
                await this.open(this.designs[0].id);
            } else {
                this.showBlank();
            }
            notify("“" + title + "” is deleted.", "success");
        });
    }

    private confirmReset(): void {
        const { id, title } = this.design!;
        this.confirm("Reset to defaults", "Put every setting of “" + title + "” back to its default?", "Reset", async () => {
            this.setPayload(await postForm<SettingsPayload>(this.configUrl(id), new URLSearchParams({ reset: "true" })));
            this.build();
            this.drawSide();
            notify("“" + title + "” is back to the defaults.", "success");
        });
    }

    private confirm(title: string, text: string, action: string, run: () => Promise<void>): void {
        const handler = () => run().catch((err) => notify((err as Error).message, "error"));
        const ui = foundationUi();
        if (ui && ui.prompt) {
            ui.prompt(title, esc(text), "warning", [{ text: "Cancel" }, { text: action, warning: true, handler }]);
        } else if (w.confirm(text)) {
            handler();
        }
    }
}

function boot(): void {
    const root = document.getElementById("twu-config-app");
    if (!root || root.hasAttribute("data-twu-started")) {
        return;
    }
    if (!w.TouchWidgetUI || !w.TouchWidgetUI.settings) {
        root.textContent = "touch-widget-ui is not loaded on this page.";
        return;
    }
    root.setAttribute("data-twu-started", "");
    const style = document.createElement("style");
    style.id = "touch-widget-ui-config-styles";
    style.textContent = css;
    document.head.appendChild(style);
    root.innerHTML = "<div class='twu-Config-loading'><coral-wait size='L' centered></coral-wait></div>";
    new ConfigApp(root).start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
} else {
    boot();
}
