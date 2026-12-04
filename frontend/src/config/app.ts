/*
 * Tools > Touch X Widget - UI: the settings console (dist/touch-widget-ui-config.js).
 *
 * Runs on /apps/touch-widget-ui/content/config.html, a Granite shell page that also loads the
 * main bundle (window.TouchWidgetUI). Everything stateful goes through that bundle, so the preview
 * is rendered and themed by exactly the code the page editor runs:
 *   - the form edits a Settings object (see core/settings.ts)
 *   - every change re-applies the theme (TouchWidgetUI.settings.applyTheme) and, for the
 *     feature switches, re-renders the preview dialog
 *   - Save posts the settings to /bin/touch-widget-ui/config.json (core bundle, SettingsServlet)
 */
import type { TouchWidgetUIApi } from "../index";
import type { Settings, SettingsPayload, ThemeSettings } from "../core/settings";
import type { DialogNode } from "../core/types";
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

class ConfigApp {
    private settings!: Settings;
    private saved = "";
    private components: Component[] = [];
    private groups: Record<string, string[]> = {};
    private preview = SAMPLE;
    private renderToken = 0;
    private stage!: HTMLElement;
    private path = "/conf/touch-widget-ui/settings";

    constructor(private readonly root: HTMLElement) {}

    async start(): Promise<void> {
        const style = document.createElement("style");
        style.id = "touch-widget-ui-config-styles";
        style.textContent = css;
        document.head.appendChild(style);

        this.root.innerHTML = "<div class='twu-Config-loading'><coral-wait size='L' centered></coral-wait></div>";
        let payload: SettingsPayload;
        try {
            const [config, components] = await Promise.all([
                getJson<SettingsPayload>(CONFIG_URL),
                getJson<{ components: Component[] }>(COMPONENTS_URL)
            ]);
            payload = config;
            this.components = components.components || [];
        } catch (err) {
            this.root.innerHTML = "<coral-alert variant='error'><coral-alert-header>Settings not available</coral-alert-header>" +
                "<coral-alert-content>" + esc((err as Error).message) + ". Is the touch-widget-ui core bundle installed and active?" +
                "</coral-alert-content></coral-alert>";
            return;
        }
        this.components.forEach((c) => {
            if (c.group) {
                (this.groups[c.group] = this.groups[c.group] || []).push(c.resourceType);
            }
        });
        this.settings = api().settings.withDefaults(payload.settings);
        this.saved = JSON.stringify(this.settings);
        this.path = payload.path || this.path;
        this.build();
        this.bindActions();
        window.addEventListener("beforeunload", (e) => {
            if (this.dirty()) {
                e.preventDefault();
                e.returnValue = "";
            }
        });
    }

    // ------------------------------------------------------------------ markup

    private build(): void {
        const s = this.settings;
        const section = (id: string, title: string, intro: string, body: string) =>
            "<section class='twu-Config-section' id='twu-config-" + id + "'><h2 class='twu-Config-heading'>" + esc(title) + "</h2>" +
            (intro ? "<p class='twu-Config-intro'>" + esc(intro) + "</p>" : "") + body + "</section>";

        const general =
            this.switchRow("enabled", "Use Touch X Widget - UI dialogs",
                "When off, the page editor shows AEM's standard dialogs for every component.") +
            FEATURES.map(([key, label, help]) => this.switchRow(key, label, help)).join("");

        const colors = "<div class='twu-Config-grid'>" + COLORS.map(([key, label]) =>
            "<label class='twu-Config-field'><span class='twu-Config-label'>" + esc(label) + "</span>" +
            "<span class='twu-Config-color'><input type='color' data-color='" + key + "' value='" + esc(this.hex(s[key] as string)) + "'>" +
            "<input is='coral-textfield' class='twu-Config-colorText' data-key='" + key + "' value='" + esc(s[key]) + "'" +
            " placeholder='" + esc(api().settings.defaults[key]) + "' aria-label='" + esc(label) + "'></span></label>").join("") + "</div>";

        const sizes = "<div class='twu-Config-grid'>" + SIZES.map(([key, label]) =>
            "<label class='twu-Config-field'><span class='twu-Config-label'>" + esc(label) + "</span>" +
            "<span class='twu-Config-size'><input is='coral-textfield' type='number' min='0' max='4000' step='1' data-key='" + key + "'" +
            " value='" + esc(s[key]) + "' placeholder='" + esc(api().settings.defaults[key]) + "'><span>px</span></span></label>").join("") +
            "</div>";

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

        const previewOptions = "<coral-select-item value='" + SAMPLE + "' selected>Sample dialog</coral-select-item>" +
            this.components.filter((c) => c.hasDialog)
                .sort((a, b) => a.title.localeCompare(b.title))
                .map((c) => "<coral-select-item value='" + esc(c.resourceType) + "'>" + esc(c.title + " - " + c.resourceType) +
                    "</coral-select-item>").join("");

        this.root.innerHTML =
            "<div class='twu-Config'>" +
            "<div class='twu-Config-form'>" +
            "<div class='twu-Config-status'><span class='twu-Config-dirty' hidden>Unsaved changes</span>" +
            "<span class='twu-Config-path'>Stored in " + esc(this.path) + "</span></div>" +
            section("general", "General", "", general) +
            section("colors", "Colours", "Colours of the dialog theme. Leave a field empty for the default.", colors) +
            section("spacing", "Spacing and size", "In pixels. Leave a field empty for the default.", sizes) +
            section("components", "Components", "Which component dialogs the page editor renders with Touch X Widget - UI. " +
                "Groups come from each component's componentGroup.", rules) +
            "</div>" +
            "<div class='twu-Config-preview'>" +
            "<div class='twu-Config-previewBar'><span class='twu-Config-previewTitle'>Live preview</span>" +
            "<coral-select class='twu-Config-previewSelect' placeholder='Preview dialog'>" + previewOptions + "</coral-select>" +
            "<span class='twu-Config-previewState'></span></div>" +
            "<div class='twu-Config-stage'></div>" +
            "</div></div>";

        this.stage = this.root.querySelector(".twu-Config-stage") as HTMLElement;
        this.bindForm();
        this.guardPreview();
        api().settings.applyTheme(this.settings);
        this.updateMatches();
        this.renderPreview();
        new ResizeObserver(() => this.fitPreview()).observe(this.stage);
    }

    private switchRow(key: keyof Settings, label: string, help: string): string {
        return "<div class='twu-Config-switch'><coral-switch data-switch='" + key + "'" + (this.settings[key] ? " checked" : "") +
            " aria-label='" + esc(label) + "'></coral-switch><div><div class='twu-Config-label'>" + esc(label) + "</div>" +
            "<div class='twu-Config-help'>" + esc(help) + "</div></div></div>";
    }

    /** #rgb / #rrggbb for the colour picker (it cannot show rgba() or 8-digit hex). */
    private hex(value: string): string {
        const v = String(value || "").trim();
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
                if (picker && api().settings.withDefaults({ [key]: input.value } as any)[key] === input.value.trim()) {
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
    private setValue(key: keyof ThemeSettings, raw: string, input: HTMLInputElement): void {
        const value = raw.trim();
        const def = api().settings.defaults[key];
        const parsed = api().settings.withDefaults({ [key]: typeof def === "number" ? Number(value) : value } as any)[key];
        const valid = value === "" || (typeof def === "number" ? /^\d+(\.\d+)?$/.test(value) : parsed === value);
        input.classList.toggle("is-invalid", !valid);
        if (!valid) {
            return;
        }
        (this.settings as any)[key] = value === "" ? def : parsed;
        this.changed("theme");
    }

    private changed(what: "theme" | "features" | "rules"): void {
        api().settings.applyTheme(this.settings);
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
        return !!this.settings && JSON.stringify(this.settings) !== this.saved;
    }

    private updateDirty(): void {
        const flag = this.root.querySelector<HTMLElement>(".twu-Config-dirty");
        if (flag) {
            flag.hidden = !this.dirty();
        }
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
            ? "<strong>" + on.length + "</strong> of " + withDialog.length + " components with a dialog use Touch X Widget - UI."
            : "Switched off: every component uses AEM's standard dialog.";

        const filter = (this.root.querySelector<HTMLInputElement>(".twu-Config-matchFilter")!.value || "").toLowerCase();
        const rows = withDialog
            .filter((c) => !filter || (c.title + " " + c.resourceType + " " + (c.group || "")).toLowerCase().indexOf(filter) >= 0)
            .map((c) => {
                const enabled = this.isEnabledFor(c.resourceType);
                return "<tr><td><div class='twu-Config-compTitle'>" + esc(c.title) + "</div><div class='twu-Config-compType'>" +
                    esc(c.resourceType) + "</div></td><td>" + esc(c.group || "") + "</td><td><span class='twu-Config-badge" +
                    (enabled ? " is-on" : "") + "'>" + (enabled ? "Touch X Widget" : "Standard") + "</span></td></tr>";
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
                    dialogPath: "/apps/touch-widget-ui/preview/cq:dialog",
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
        wrapper.appendChild(document.adoptNode(form));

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
            text = "How Touch X Widget - UI dialogs look with these settings";
        } else {
            on = this.isEnabledFor(this.preview);
            text = on ? "This component uses Touch X Widget - UI" : "This component uses AEM's standard dialog";
        }
        el.textContent = text;
        el.classList.toggle("is-on", on);
    }

    // ------------------------------------------------------------------ save / reset

    private bindActions(): void {
        document.getElementById("twu-config-save")?.addEventListener("click", () => this.save());
        document.getElementById("twu-config-reset")?.addEventListener("click", () => this.confirmReset());
        document.addEventListener("keydown", (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "s") {
                e.preventDefault();
                this.save();
            }
        });
    }

    private async post(body: URLSearchParams): Promise<SettingsPayload> {
        const token = await getJson<{ token: string }>(CSRF_URL).then((t) => t.token, () => "");
        const res = await fetch(CONFIG_URL, {
            method: "POST",
            credentials: "same-origin",
            headers: { "CSRF-Token": token, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", Accept: "application/json" },
            body: body.toString()
        });
        if (!res.ok) {
            const text = await res.text();
            const m = /<title>([^<]*)<\/title>/i.exec(text) || /<h1>([^<]*)<\/h1>/i.exec(text);
            throw new Error((m ? m[1] : "HTTP " + res.status).trim());
        }
        return res.json();
    }

    /** Every setting is sent; one still at its default is sent empty, so it is not stored. */
    private body(): URLSearchParams {
        const defaults = api().settings.defaults as any;
        const body = new URLSearchParams();
        body.append("_charset_", "utf-8");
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
            const payload = await this.post(this.body());
            this.settings = api().settings.withDefaults(payload.settings);
            this.saved = JSON.stringify(this.settings);
            this.updateDirty();
            notify("Settings saved. Editors get them the next time they open the page editor.", "success");
        } catch (err) {
            notify("Could not save: " + (err as Error).message, "error");
        }
    }

    private confirmReset(): void {
        const doReset = async () => {
            try {
                const payload = await this.post(new URLSearchParams({ reset: "true" }));
                this.settings = api().settings.withDefaults(payload.settings);
                this.saved = JSON.stringify(this.settings);
                this.build();
                notify("Settings reset to the defaults.", "success");
            } catch (err) {
                notify("Could not reset: " + (err as Error).message, "error");
            }
        };
        const ui = foundationUi();
        if (ui && ui.prompt) {
            ui.prompt("Reset settings", "Delete the saved settings and go back to the defaults?", "warning", [
                { text: "Cancel" },
                { text: "Reset", warning: true, handler: doReset }
            ]);
        } else if (w.confirm("Delete the saved settings and go back to the defaults?")) {
            doReset();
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
    new ConfigApp(root).start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
} else {
    boot();
}
