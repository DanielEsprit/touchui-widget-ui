/*
 * Tools > Design Tokens (dist/twu-design-tokens.js).
 *
 * Runs on /apps/twu-design-tokens/content/console.html. Everything is stored by the core
 * bundle (DesignTokensServlet, /bin/twu-design-tokens/tokens.json):
 *   /conf/touch-widget-ui/design-tokens/<library>/v<n>   one DTCG document per version
 *
 * The console lists the libraries and their versions, shows a version's tokens as a tree (with a
 * filter), lets every version be edited (add, change, delete tokens; save), creates new versions
 * (a copy, or an import whose changes are shown before it is created), exports a version as a
 * .tokens.json file and compares any two versions of any libraries.
 */
import css from "./tokens.css?inline";
import { contextReference } from "@shared/references";
import { isColorValue } from "@shared/values";

const URL_TOKENS = "/bin/twu-design-tokens/tokens.json";
const CSRF_URL = "/libs/granite/csrf/token.json";
const TYPES = ["", "color", "dimension", "fontFamily", "fontWeight", "duration", "cubicBezier", "number",
    "shadow", "border", "typography", "gradient", "transition", "strokeStyle"];

interface VersionInfo {
    name: string;
    number: number;
    title: string;
    description: string;
    source: string;
    basedOn: string | null;
    tokenCount: number;
    created: string | null;
    createdBy: string;
    modified: string | null;
    modifiedBy: string;
}

interface Library {
    id: string;
    title: string;
    description: string;
    latest: string | null;
    versions: VersionInfo[];
}

interface Item {
    path: string;
    type: string;
    value: string;
    raw: string;
    alias: string | null;
    description: string;
    reference: string;
}

interface VersionData {
    library: Library;
    version: VersionInfo;
    tokens: Record<string, any>;
    items: Item[];
}

interface Change {
    path: string;
    kind: "added" | "removed" | "changed";
    fields: string[];
    before: Item | null;
    after: Item | null;
}

interface Changes {
    from: string | null;
    to: string;
    summary: { added: number; removed: number; changed: number; unchanged: number; before: number; after: number };
    changes: Change[];
}

const w = window as any;

function esc(value: unknown): string {
    return String(value === undefined || value === null ? "" : value)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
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

async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (!res.ok) {
        throw new Error(await errorText(res));
    }
    return res.json();
}

async function errorText(res: Response): Promise<string> {
    const text = await res.text().catch(() => "");
    const m = /<title>([^<]*)<\/title>/i.exec(text) || /<h1>([^<]*)<\/h1>/i.exec(text);
    const message = m ? m[1].trim() : "HTTP " + res.status;
    // Sling's error page title is "<status> <message>"
    return message.replace(/^\d{3}\s+/, "");
}

let csrf: Promise<string> | null = null;

async function post<T>(params: Record<string, string | undefined | null>): Promise<T> {
    csrf = csrf || getJson<{ token: string }>(CSRF_URL).then((t) => t.token, () => "");
    const body = new URLSearchParams();
    body.append("_charset_", "utf-8");
    Object.keys(params).forEach((k) => {
        const v = params[k];
        if (v !== undefined && v !== null) {
            body.append(k, v);
        }
    });
    const res = await fetch(URL_TOKENS, {
        method: "POST",
        credentials: "same-origin",
        headers: { "CSRF-Token": await csrf, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", Accept: "application/json" },
        body: body.toString()
    });
    if (!res.ok) {
        csrf = null;
        throw new Error(await errorText(res));
    }
    return res.json();
}

function date(value: string | null): string {
    if (!value) {
        return "";
    }
    const d = new Date(value);
    return isNaN(d.getTime()) ? value : d.toLocaleString();
}

function swatch(value: string | null | undefined, type?: string): string {
    return value && isColorValue(value, type)
        ? "<span class='twu-Tokens-swatch' style='background:" + esc(value) + "'></span>" : "";
}

function readFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
    });
}

/** The token or group at a path of a DTCG document (undefined when there is none). */
function nodeAt(doc: Record<string, any>, path: string): any {
    return path.split(".").reduce((node, name) => node && typeof node === "object" ? node[name] : undefined, doc as any);
}

function isToken(node: any): boolean {
    return node && typeof node === "object" && !Array.isArray(node) && Object.prototype.hasOwnProperty.call(node, "$value");
}

function childNames(node: Record<string, any>): string[] {
    return Object.keys(node).filter((k) => k.charAt(0) !== "$" && node[k] && typeof node[k] === "object" && !Array.isArray(node[k]));
}

/** What the value field holds: a string as it is, anything else as JSON. */
function valueText(value: unknown): string {
    if (value === undefined) {
        return "";
    }
    return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

/** The $value an edited text stands for: JSON when it is JSON (objects, arrays, numbers), else the text. */
function parseValue(text: string, type: string): unknown {
    const t = text.trim();
    if (/^[{[]/.test(t)) {
        return JSON.parse(t);
    }
    if (/^-?\d+(?:\.\d+)?$/.test(t) && ["number", "fontWeight"].indexOf(type) >= 0) {
        return Number(t);
    }
    if (t === "true" || t === "false") {
        return t === "true";
    }
    return text;
}

// ------------------------------------------------------------------ modal

interface ModalButton {
    text: string;
    primary?: boolean;
    warning?: boolean;
    /** Return false to keep the modal open. */
    handler?: (modal: HTMLElement) => boolean | void | Promise<boolean | void>;
}

function modal(title: string, body: string, buttons: ModalButton[], wide = false): HTMLElement {
    const el = document.createElement("div");
    el.className = "twu-Tokens-modal";
    el.innerHTML = "<div class='twu-Tokens-modalBox" + (wide ? " is-wide" : "") + "' role='dialog' aria-modal='true' aria-label='" + esc(title) + "'>" +
        "<h2 class='twu-Tokens-modalTitle'>" + esc(title) + "</h2><div class='twu-Tokens-modalBody'>" + body + "</div>" +
        "<div class='twu-Tokens-modalFoot'>" + buttons.map((b, i) =>
            "<button is='coral-button' type='button' data-i='" + i + "' variant='" + (b.warning ? "warning" : b.primary ? "primary" : "default") + "'>" +
            esc(b.text) + "</button>").join("") + "</div></div>";
    const close = () => {
        el.remove();
        document.removeEventListener("keydown", onKey, true);
    };
    const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
            e.stopPropagation();
            close();
        }
    };
    document.addEventListener("keydown", onKey, true);
    el.addEventListener("click", async (e) => {
        const btn = (e.target as Element).closest<HTMLButtonElement>("button[data-i]");
        if (!btn || !el.contains(btn)) {
            return;
        }
        const b = buttons[Number(btn.dataset.i)];
        if (b.handler) {
            btn.disabled = true;
            try {
                if ((await b.handler(el)) === false) {
                    return;
                }
            } catch (err) {
                notify((err as Error).message, "error");
                return;
            } finally {
                btn.disabled = false;
            }
        }
        close();
    });
    document.body.appendChild(el);
    const first = el.querySelector<HTMLElement>("input, textarea, select");
    (first || el.querySelector<HTMLElement>("button"))?.focus();
    return el;
}

function confirmBox(title: string, text: string, action: string, run: () => Promise<void>): void {
    modal(title, "<p>" + esc(text) + "</p>", [{ text: "Cancel" }, { text: action, warning: true, handler: run }]);
}

function field(label: string, control: string, help = ""): string {
    return "<label class='twu-Tokens-field'><span class='twu-Tokens-label'>" + esc(label) + "</span>" + control +
        (help ? "<span class='twu-Tokens-help'>" + esc(help) + "</span>" : "") + "</label>";
}

function inputValue(root: Element, name: string): string {
    const el = root.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("[name='" + name + "']");
    return el ? el.value : "";
}

/** The tokens file chosen in a modal, or the JSON pasted into it. */
async function importText(root: Element): Promise<string> {
    const file = root.querySelector<HTMLInputElement>("input[type=file]");
    if (file && file.files && file.files[0]) {
        return readFile(file.files[0]);
    }
    return inputValue(root, "json");
}

const IMPORT_FIELDS =
    field("DTCG tokens file", "<input type='file' accept='.json,application/json'>",
        "A Design Tokens Community Group file (.tokens.json). Or paste its JSON below.") +
    field("JSON", "<textarea name='json' class='twu-Tokens-code' rows='8' spellcheck='false' placeholder='{ \"color\": { \"brand\": { \"$type\": \"color\", \"$value\": \"#0a5cff\" } } }'></textarea>");

// ------------------------------------------------------------------ changes

function changesHtml(c: Changes, emptyText: string): string {
    const s = c.summary;
    const head = "<div class='twu-Tokens-summary'>" +
        "<span class='twu-Tokens-chip is-added'>" + s.added + " added</span>" +
        "<span class='twu-Tokens-chip is-changed'>" + s.changed + " changed</span>" +
        "<span class='twu-Tokens-chip is-removed'>" + s.removed + " removed</span>" +
        "<span class='twu-Tokens-chip'>" + s.unchanged + " unchanged</span>" +
        "<span class='twu-Tokens-summaryCount'>" + s.before + " → " + s.after + " tokens</span></div>";
    if (!c.changes.length) {
        return head + "<p class='twu-Tokens-empty'>" + esc(emptyText) + "</p>";
    }
    const cell = (t: Item | null, other: Item | null) => t
        ? "<div class='twu-Tokens-diffValue'>" + swatch(t.value, t.type) + "<code>" + esc(t.value) + "</code></div>" +
          (other && other.value === t.value && other.raw !== t.raw ? "<div class='twu-Tokens-diffMeta'>stored as <code>" + esc(t.raw) + "</code></div>" : "") +
          (t.alias ? "<div class='twu-Tokens-diffMeta'>→ {" + esc(t.alias) + "}</div>" : "") +
          (t.type ? "<div class='twu-Tokens-diffMeta'>" + esc(t.type) + "</div>" : "")
        : "<span class='twu-Tokens-muted'>—</span>";
    return head + "<div class='twu-Tokens-diffFilter'>" +
        ["all", "added", "changed", "removed"].map((k, i) =>
            "<button type='button' class='twu-Tokens-tab" + (i === 0 ? " is-active" : "") + "' data-kind='" + k + "'>" + k + "</button>").join("") +
        "<input is='coral-textfield' class='twu-Tokens-diffSearch' placeholder='Filter by name or value' aria-label='Filter changes'></div>" +
        "<table class='twu-Tokens-diff'><thead><tr><th>Token</th><th>Before</th><th>After</th></tr></thead><tbody>" +
        c.changes.map((ch) =>
            "<tr class='is-" + ch.kind + "' data-kind='" + ch.kind + "' data-text='" +
            esc((ch.path + " " + (ch.before ? ch.before.value : "") + " " + (ch.after ? ch.after.value : "")).toLowerCase()) + "'>" +
            "<td><span class='twu-Tokens-kind is-" + ch.kind + "'>" + ch.kind + "</span><code class='twu-Tokens-path'>" + esc(ch.path) + "</code>" +
            (ch.kind === "changed" && ch.fields.length ? "<div class='twu-Tokens-diffMeta'>" + esc(ch.fields.join(", ")) + "</div>" : "") + "</td>" +
            "<td>" + cell(ch.before, ch.after) + "</td><td>" + cell(ch.after, ch.before) + "</td></tr>").join("") +
        "</tbody></table>";
}

/** The kind tabs and the filter of a changes table. */
function bindChanges(root: Element): void {
    let kind = "all";
    const apply = () => {
        const q = (root.querySelector<HTMLInputElement>(".twu-Tokens-diffSearch")?.value || "").toLowerCase().trim();
        root.querySelectorAll<HTMLElement>(".twu-Tokens-diff tbody tr").forEach((tr) => {
            tr.hidden = (kind !== "all" && tr.dataset.kind !== kind) || (!!q && (tr.dataset.text || "").indexOf(q) < 0);
        });
    };
    root.querySelectorAll<HTMLElement>(".twu-Tokens-diffFilter [data-kind]").forEach((b) => b.addEventListener("click", () => {
        kind = b.dataset.kind || "all";
        root.querySelectorAll(".twu-Tokens-diffFilter [data-kind]").forEach((x) => x.classList.toggle("is-active", x === b));
        apply();
    }));
    root.querySelector(".twu-Tokens-diffSearch")?.addEventListener("input", apply);
}

// ------------------------------------------------------------------ app

type View = "tokens" | "versions" | "compare";

class TokensApp {
    private libraries: Library[] = [];
    private lib: Library | null = null;
    private data: VersionData | null = null;
    /** The version being edited (a copy of data.tokens). */
    private doc: Record<string, any> = {};
    private saved = "";
    private selected: string | null = null;
    private view: View = "tokens";
    private filter = "";
    private open = new Set<string>();

    constructor(private readonly root: HTMLElement) {}

    async start(): Promise<void> {
        const style = document.createElement("style");
        style.textContent = css;
        document.head.appendChild(style);
        this.root.innerHTML = "<div class='twu-Tokens-loading'><coral-wait size='L' centered></coral-wait></div>";
        try {
            await this.loadLibraries();
        } catch (err) {
            this.root.innerHTML = "<coral-alert variant='error'><coral-alert-header>Design tokens not available</coral-alert-header>" +
                "<coral-alert-content>" + esc((err as Error).message) + ". Is the touch-widget-ui core bundle installed and active?" +
                "</coral-alert-content></coral-alert>";
            return;
        }
        document.getElementById("twu-tokens-newlibrary")?.addEventListener("click", () => this.newLibrary());
        window.addEventListener("beforeunload", (e) => {
            if (this.dirty()) {
                e.preventDefault();
                e.returnValue = "";
            }
        });
        document.addEventListener("keydown", (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "s" && this.data) {
                e.preventDefault();
                this.saveVersion();
            }
        });
        const params = new URLSearchParams(location.search);
        const first = this.libraries.find((l) => l.id === params.get("library")) || this.libraries[0];
        if (first) {
            await this.openVersion(first.id, params.get("version") || first.latest || "latest");
        } else {
            this.render();
        }
    }

    private dirty(): boolean {
        return !!this.data && JSON.stringify(this.doc) !== this.saved;
    }

    private async loadLibraries(): Promise<void> {
        const res = await getJson<{ libraries: Library[] }>(URL_TOKENS);
        this.libraries = res.libraries || [];
    }

    private async openVersion(library: string, version: string, keepView = false): Promise<void> {
        if (this.dirty() && !w.confirm("Discard the changes to " + this.label() + "?")) {
            return;
        }
        const data = await getJson<VersionData>(URL_TOKENS + "?library=" + encodeURIComponent(library) + "&version=" + encodeURIComponent(version));
        this.setData(data);
        if (!keepView) {
            this.selected = null;
            this.open.clear();
        }
        history.replaceState(null, "", location.pathname + "?library=" + encodeURIComponent(library) + "&version=" + data.version.name);
        this.render();
    }

    private setData(data: VersionData): void {
        this.data = data;
        this.lib = data.library;
        const i = this.libraries.findIndex((l) => l.id === data.library.id);
        if (i >= 0) {
            this.libraries[i] = data.library;
        } else {
            this.libraries.push(data.library);
        }
        this.doc = clone(data.tokens || {});
        this.saved = JSON.stringify(this.doc);
    }

    private label(): string {
        return this.data ? (this.data.library.title || this.data.library.id) + " " + this.data.version.name : "";
    }

    // ------------------------------------------------------------------ layout

    private render(): void {
        const libs = this.libraries.map((l) => {
            const active = this.lib && this.lib.id === l.id;
            return "<li class='twu-Tokens-lib" + (active ? " is-active" : "") + "'>" +
                "<button type='button' class='twu-Tokens-libHead' data-lib='" + esc(l.id) + "'>" +
                "<span class='twu-Tokens-libTitle'>" + esc(l.title || l.id) + "</span>" +
                "<span class='twu-Tokens-libId'>" + esc(l.id) + " · " + l.versions.length + " version" + (l.versions.length === 1 ? "" : "s") + "</span></button>" +
                (active ? "<ul class='twu-Tokens-versions'>" + l.versions.slice().reverse().map((v) =>
                    "<li><button type='button' class='twu-Tokens-ver" + (this.data && this.data.version.name === v.name ? " is-active" : "") + "'" +
                    " data-lib='" + esc(l.id) + "' data-ver='" + esc(v.name) + "'><span>" + esc(v.name) + (v.title ? " · " + esc(v.title) : "") + "</span>" +
                    (v.name === l.latest ? "<span class='twu-Tokens-badge'>latest</span>" : "") + "</button></li>").join("") + "</ul>" : "") +
                "</li>";
        }).join("");

        const side = "<aside class='twu-Tokens-side'><h2 class='twu-Tokens-sideHead'>Libraries</h2>" +
            (libs ? "<ul class='twu-Tokens-libs'>" + libs + "</ul>"
                : "<p class='twu-Tokens-empty'>No design token libraries yet.</p>") +
            "<button is='coral-button' icon='add' class='twu-Tokens-sideAdd' data-action='newLibrary'>New library</button></aside>";

        let main: string;
        if (!this.data) {
            main = "<div class='twu-Tokens-blank'><h2>Design tokens</h2><p>A library holds design tokens (colours, sizes, type...) " +
                "in versions. Sites choose a library and a version in the Configuration Browser; dialogs insert " +
                "<code>${design:token.path}</code> references, which pages show as the token's value.</p>" +
                "<button is='coral-button' variant='cta' icon='add' data-action='newLibrary'>Create a library</button></div>";
        } else {
            const d = this.data;
            const v = d.version;
            const meta = [v.source === "import" ? "imported" : v.source === "copy" ? "copied from " + (v.basedOn || "") : "created",
                date(v.created) + (v.createdBy ? " by " + v.createdBy : "")].filter(Boolean).join(" ");
            main = "<header class='twu-Tokens-head'><div class='twu-Tokens-headText'>" +
                "<h2 class='twu-Tokens-title'>" + esc(d.library.title || d.library.id) + " <span class='twu-Tokens-titleVer'>" + esc(v.name) +
                (v.title ? " · " + esc(v.title) : "") + "</span>" + (v.name === d.library.latest ? "<span class='twu-Tokens-badge'>latest</span>" : "") + "</h2>" +
                "<p class='twu-Tokens-meta'>" + esc(d.library.description) + (d.library.description ? " · " : "") + esc(meta) +
                (v.modified ? " · saved " + esc(date(v.modified)) + (v.modifiedBy ? " by " + esc(v.modifiedBy) : "") : "") + "</p></div>" +
                "<div class='twu-Tokens-headActions'>" +
                "<span class='twu-Tokens-dirty' hidden>Unsaved changes</span>" +
                "<button is='coral-button' variant='primary' icon='saveFloppy' data-action='save'>Save version</button>" +
                "<button is='coral-button' icon='layers' data-action='newVersion'>New version</button>" +
                "<button is='coral-button' variant='quiet' icon='download' data-action='download' title='Download as a DTCG file'>Export</button>" +
                "</div></header>" +
                "<nav class='twu-Tokens-tabs'>" + ([["tokens", "Tokens"], ["versions", "Versions & library"], ["compare", "Compare"]] as [View, string][])
                    .map(([id, text]) => "<button type='button' class='twu-Tokens-tab" + (this.view === id ? " is-active" : "") + "' data-view='" + id + "'>" + text + "</button>").join("") +
                "</nav><div class='twu-Tokens-body'></div>";
        }
        this.root.innerHTML = "<div class='twu-Tokens'>" + side + "<main class='twu-Tokens-main'>" + main + "</main></div>";
        this.bindLayout();
        this.renderBody();
        this.updateDirty();
    }

    private bindLayout(): void {
        this.root.querySelectorAll<HTMLElement>("[data-action]").forEach((b) => b.addEventListener("click", () => {
            switch (b.dataset.action) {
                case "newLibrary": this.newLibrary(); break;
                case "save": this.saveVersion(); break;
                case "newVersion": this.newVersion(); break;
                case "download": this.download(); break;
            }
        }));
        this.root.querySelectorAll<HTMLElement>(".twu-Tokens-libHead").forEach((b) => b.addEventListener("click", () => {
            const lib = this.libraries.find((l) => l.id === b.dataset.lib);
            if (lib && (!this.lib || this.lib.id !== lib.id)) {
                this.openVersion(lib.id, lib.latest || "latest").catch((err) => notify(err.message, "error"));
            }
        }));
        this.root.querySelectorAll<HTMLElement>(".twu-Tokens-ver").forEach((b) => b.addEventListener("click", () => {
            this.openVersion(b.dataset.lib || "", b.dataset.ver || "", true).catch((err) => notify(err.message, "error"));
        }));
        this.root.querySelectorAll<HTMLElement>(".twu-Tokens-tabs [data-view]").forEach((b) => b.addEventListener("click", () => {
            this.view = b.dataset.view as View;
            this.root.querySelectorAll(".twu-Tokens-tabs [data-view]").forEach((x) => x.classList.toggle("is-active", x === b));
            this.renderBody();
        }));
    }

    private updateDirty(): void {
        const el = this.root.querySelector<HTMLElement>(".twu-Tokens-dirty");
        if (el) {
            el.hidden = !this.dirty();
        }
    }

    private renderBody(): void {
        const body = this.root.querySelector<HTMLElement>(".twu-Tokens-body");
        if (!body || !this.data) {
            return;
        }
        if (this.view === "tokens") {
            this.renderTokens(body);
        } else if (this.view === "versions") {
            this.renderVersions(body);
        } else {
            this.renderCompare(body);
        }
    }

    // ------------------------------------------------------------------ tokens

    private itemFor(path: string): Item | undefined {
        return this.data ? this.data.items.find((i) => i.path === path) : undefined;
    }

    private renderTokens(body: HTMLElement): void {
        body.innerHTML = "<div class='twu-Tokens-browse'>" +
            "<section class='twu-Tokens-treePane'><div class='twu-Tokens-treeBar'>" +
            "<input is='coral-textfield' type='search' class='twu-Tokens-filter' placeholder='Filter by name, value or type' aria-label='Filter tokens' value='" + esc(this.filter) + "'>" +
            "<button is='coral-button' variant='quiet' icon='add' data-tree='add'>Token</button>" +
            "<button is='coral-button' variant='quiet' icon='chevronDown' data-tree='expand' title='Expand all'></button>" +
            "<button is='coral-button' variant='quiet' icon='chevronUp' data-tree='collapse' title='Collapse all'></button>" +
            "</div><div class='twu-Tokens-tree' role='tree'></div></section>" +
            "<section class='twu-Tokens-detail'></section></div>";
        const filter = body.querySelector<HTMLInputElement>(".twu-Tokens-filter")!;
        filter.addEventListener("input", () => {
            this.filter = filter.value;
            this.renderTree();
        });
        body.querySelector("[data-tree='add']")!.addEventListener("click", () => {
            const node = this.selected ? nodeAt(this.doc, this.selected) : null;
            const group = this.selected ? (isToken(node) ? this.selected.split(".").slice(0, -1).join(".") : this.selected) : "";
            this.editToken(null, group);
        });
        body.querySelector("[data-tree='expand']")!.addEventListener("click", () => {
            this.groups(this.doc, "").forEach((g) => this.open.add(g));
            this.renderTree();
        });
        body.querySelector("[data-tree='collapse']")!.addEventListener("click", () => {
            this.open.clear();
            this.renderTree();
        });
        this.renderTree();
        this.renderDetail();
    }

    private groups(node: Record<string, any>, prefix: string): string[] {
        const out: string[] = [];
        childNames(node).forEach((name) => {
            const path = prefix ? prefix + "." + name : name;
            if (!isToken(node[name])) {
                out.push(path);
                out.push(...this.groups(node[name], path));
            }
        });
        return out;
    }

    private renderTree(): void {
        const tree = this.root.querySelector<HTMLElement>(".twu-Tokens-tree");
        if (!tree) {
            return;
        }
        const q = this.filter.trim().toLowerCase();
        const savedDoc = JSON.parse(this.saved || "{}");
        let count = 0;
        const row = (path: string, name: string, node: any, depth: number): string => {
            const pad = " style='padding-left:" + (8 + depth * 16) + "px'";
            if (isToken(node)) {
                const item = this.itemFor(path);
                const type = node.$type || (item && item.type) || "";
                const value = item && JSON.stringify(nodeAt(savedDoc, path)) === JSON.stringify(node)
                    ? item.value : valueText(node.$value);
                if (q && (path + " " + value + " " + type).toLowerCase().indexOf(q) < 0) {
                    return "";
                }
                count++;
                return "<div class='twu-Tokens-row is-token" + (this.selected === path ? " is-selected" : "") + "' role='treeitem' tabindex='0' data-path='" + esc(path) + "'" + pad + ">" +
                    swatch(value, type) + "<span class='twu-Tokens-rowName'>" + esc(q ? path : name) + "</span>" +
                    "<span class='twu-Tokens-rowValue'>" + esc(value.length > 60 ? value.slice(0, 60) + "…" : value) + "</span>" +
                    (type ? "<span class='twu-Tokens-type'>" + esc(type) + "</span>" : "") + "</div>";
            }
            const kids = childNames(node).map((k) => row(path ? path + "." + k : k, k, node[k], q ? depth : depth + 1)).join("");
            if (!path) {
                return kids;
            }
            if (q) {
                return kids; // filtered: a flat list of matching tokens
            }
            const open = this.open.has(path);
            const n = this.countTokens(node);
            return "<div class='twu-Tokens-row is-group" + (this.selected === path ? " is-selected" : "") + "' role='treeitem' tabindex='0' aria-expanded='" + open + "' data-group='" + esc(path) + "'" + pad + ">" +
                "<coral-icon icon='" + (open ? "chevronDown" : "chevronRight") + "' size='XS'></coral-icon>" +
                "<span class='twu-Tokens-rowName'>" + esc(name) + "</span><span class='twu-Tokens-count'>" + n + "</span></div>" +
                (open ? kids : "");
        };
        const html = row("", "", this.doc, 0);
        tree.innerHTML = html || "<p class='twu-Tokens-empty'>" + (q ? "No token matches “" + esc(this.filter) + "”." : "This version has no tokens yet. Add one, or create a new version by importing a DTCG file.") + "</p>";
        if (q) {
            tree.insertAdjacentHTML("afterbegin", "<p class='twu-Tokens-treeNote'>" + count + " matching token" + (count === 1 ? "" : "s") + "</p>");
        }
        tree.querySelectorAll<HTMLElement>("[data-group]").forEach((el) => {
            const toggle = () => {
                const g = el.dataset.group!;
                if (this.open.has(g)) {
                    this.open.delete(g);
                } else {
                    this.open.add(g);
                }
                this.selected = g;
                this.renderTree();
                this.renderDetail();
                this.root.querySelector<HTMLElement>("[data-group='" + CSS.escape(g) + "']")?.focus();
            };
            el.addEventListener("click", toggle);
            el.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggle();
                }
            });
        });
        tree.querySelectorAll<HTMLElement>("[data-path]").forEach((el) => {
            const pick = () => {
                this.selected = el.dataset.path!;
                tree.querySelectorAll(".is-selected").forEach((x) => x.classList.remove("is-selected"));
                el.classList.add("is-selected");
                this.renderDetail();
            };
            el.addEventListener("click", pick);
            el.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    pick();
                }
            });
        });
    }

    private countTokens(node: Record<string, any>): number {
        return childNames(node).reduce((n, k) => n + (isToken(node[k]) ? 1 : this.countTokens(node[k])), 0);
    }

    private renderDetail(): void {
        const pane = this.root.querySelector<HTMLElement>(".twu-Tokens-detail");
        if (!pane) {
            return;
        }
        const path = this.selected;
        const node = path ? nodeAt(this.doc, path) : undefined;
        if (!path || node === undefined) {
            const total = this.countTokens(this.doc);
            pane.innerHTML = "<div class='twu-Tokens-detailEmpty'><p><strong>" + total + "</strong> token" + (total === 1 ? "" : "s") + " in " + esc(this.label()) + ".</p>" +
                "<p>Pick a token to see its value and its reference, or to change it.</p>" +
                "<p class='twu-Tokens-help'>In a dialog, right-click a field and choose <em>Insert value from context</em> to use a token.</p></div>";
            return;
        }
        if (!isToken(node)) {
            pane.innerHTML = "<h3 class='twu-Tokens-detailTitle'>" + esc(path) + "</h3><p class='twu-Tokens-meta'>Group · " + this.countTokens(node) + " tokens" +
                (node.$type ? " · type " + esc(node.$type) + " (inherited by its tokens)" : "") + "</p>" +
                (node.$description ? "<p>" + esc(node.$description) + "</p>" : "") +
                "<div class='twu-Tokens-detailActions'><button is='coral-button' icon='add' data-d='add'>Add token here</button>" +
                "<button is='coral-button' variant='quiet' icon='delete' data-d='delete'>Delete group</button></div>";
            pane.querySelector("[data-d='add']")!.addEventListener("click", () => this.editToken(null, path));
            pane.querySelector("[data-d='delete']")!.addEventListener("click", () =>
                confirmBox("Delete group", "Delete " + path + " and its " + this.countTokens(node) + " tokens from this version? (Saved when you save the version.)", "Delete", async () => {
                    this.remove(path);
                }));
            return;
        }
        const item = this.itemFor(path);
        const changed = !item || JSON.stringify(nodeAt(JSON.parse(this.saved), path)) !== JSON.stringify(node);
        const ref = contextReference("design", "token." + path);
        const value = changed ? valueText(node.$value) : item!.value;
        const type = node.$type || (item && item.type) || "";
        const row = (k: string, v: string) => "<dt>" + esc(k) + "</dt><dd>" + v + "</dd>";
        pane.innerHTML = "<h3 class='twu-Tokens-detailTitle'>" + swatch(value, type) + esc(path) + "</h3>" +
            (node.$description ? "<p>" + esc(node.$description) + "</p>" : "") +
            "<dl class='twu-Tokens-props'>" +
            row("Value", "<code class='twu-Tokens-value'>" + esc(value) + "</code>" + (changed ? " <span class='twu-Tokens-muted'>(unsaved)</span>" : "")) +
            row("Type", esc(type || "—")) +
            (item && item.alias && !changed ? row("Alias of", "<button type='button' class='twu-Tokens-link' data-goto='" + esc(item.alias) + "'>{" + esc(item.alias) + "}</button>") : "") +
            row("Stored as", "<pre class='twu-Tokens-code'>" + esc(valueText(node.$value)) + "</pre>") +
            row("Reference", "<code class='twu-Tokens-ref'>" + esc(ref) + "</code> <button is='coral-button' variant='quiet' icon='copy' data-d='copy' title='Copy the reference'></button>") +
            "</dl><div class='twu-Tokens-detailActions'>" +
            "<button is='coral-button' icon='edit' data-d='edit'>Edit</button>" +
            "<button is='coral-button' variant='quiet' icon='delete' data-d='delete'>Delete</button></div>";
        pane.querySelector("[data-d='copy']")!.addEventListener("click", () => {
            (navigator.clipboard ? navigator.clipboard.writeText(ref) : Promise.reject())
                .then(() => notify("Copied " + ref, "info"), () => w.prompt("Reference", ref));
        });
        pane.querySelector("[data-d='edit']")!.addEventListener("click", () => this.editToken(path, ""));
        pane.querySelector("[data-d='delete']")!.addEventListener("click", () =>
            confirmBox("Delete token", "Delete " + path + " from this version? (Saved when you save the version.)", "Delete", async () => {
                this.remove(path);
            }));
        pane.querySelector<HTMLElement>("[data-goto]")?.addEventListener("click", (e) => {
            const target = (e.currentTarget as HTMLElement).dataset.goto!;
            this.reveal(target);
        });
    }

    private reveal(path: string): void {
        const parts = path.split(".");
        for (let i = 1; i < parts.length; i++) {
            this.open.add(parts.slice(0, i).join("."));
        }
        this.selected = path;
        this.filter = "";
        const f = this.root.querySelector<HTMLInputElement>(".twu-Tokens-filter");
        if (f) {
            f.value = "";
        }
        this.renderTree();
        this.renderDetail();
        this.root.querySelector<HTMLElement>("[data-path='" + CSS.escape(path) + "']")?.scrollIntoView({ block: "nearest" });
    }

    private remove(path: string): void {
        const parts = path.split(".");
        const parent = parts.length > 1 ? nodeAt(this.doc, parts.slice(0, -1).join(".")) : this.doc;
        if (parent) {
            delete parent[parts[parts.length - 1]];
        }
        this.selected = null;
        this.renderTree();
        this.renderDetail();
        this.updateDirty();
    }

    /** Add (path null, under a group) or change a token. */
    private editToken(path: string | null, group: string): void {
        const node = path ? nodeAt(this.doc, path) : { $value: "" };
        const ownType = node.$type || "";
        const inherited = path && !ownType ? (this.itemFor(path)?.type || "") : "";
        const types = TYPES.indexOf(ownType) < 0 ? TYPES.concat(ownType) : TYPES;
        const body =
            field("Name", "<input is='coral-textfield' name='path' value='" + esc(path || (group ? group + "." : "")) + "' spellcheck='false' placeholder='forms.title.padding'>",
                "Dot-separated: the groups, then the token. Renaming moves the token.") +
            field("Type", "<select name='type' class='twu-Tokens-select'>" + types.map((t) =>
                "<option value='" + esc(t) + "'" + (t === ownType ? " selected" : "") + ">" + esc(t || (inherited ? "inherited (" + inherited + ")" : "none / inherited")) + "</option>").join("") + "</select>") +
            field("Value", "<textarea name='value' class='twu-Tokens-code' rows='4' spellcheck='false'>" + esc(valueText(node.$value)) + "</textarea>",
                "Text such as #0a5cff or 16px, an alias such as {color.brand}, or JSON such as {\"value\": 16, \"unit\": \"px\"}.") +
            field("Description", "<input is='coral-textfield' name='description' value='" + esc(node.$description || "") + "'>");
        modal(path ? "Edit token" : "Add token", body, [
            { text: "Cancel" },
            {
                text: path ? "Apply" : "Add", primary: true, handler: (m) => {
                    const target = inputValue(m, "path").trim().replace(/^\.+|\.+$/g, "");
                    if (!target || target.split(".").some((p) => !p || /[{}$]/.test(p) || p.charAt(0) === "$")) {
                        throw new Error("Give the token a name like forms.title.padding (no empty parts, no { } or $).");
                    }
                    const type = inputValue(m, "type");
                    let value: unknown;
                    try {
                        value = parseValue(inputValue(m, "value"), type || inherited);
                    } catch (err) {
                        throw new Error("The value is not valid JSON: " + (err as Error).message);
                    }
                    if (value === "") {
                        throw new Error("Give the token a value.");
                    }
                    const existing = nodeAt(this.doc, target);
                    if (target !== path && existing !== undefined) {
                        throw new Error(target + " already exists.");
                    }
                    const next: Record<string, any> = path ? clone(node) : {};
                    next.$value = value;
                    if (type) {
                        next.$type = type;
                    } else {
                        delete next.$type;
                    }
                    const description = inputValue(m, "description").trim();
                    if (description) {
                        next.$description = description;
                    } else {
                        delete next.$description;
                    }
                    if (path && target !== path) {
                        this.remove(path);
                    }
                    if (!this.put(target, next)) {
                        throw new Error("A token cannot hold other tokens: a part of " + target + " is a token.");
                    }
                    this.reveal(target);
                    this.updateDirty();
                }
            }
        ]);
    }

    private put(path: string, token: Record<string, any>): boolean {
        const parts = path.split(".");
        let node: any = this.doc;
        for (let i = 0; i < parts.length - 1; i++) {
            if (node[parts[i]] === undefined) {
                node[parts[i]] = {};
            }
            node = node[parts[i]];
            if (!node || typeof node !== "object" || isToken(node)) {
                return false;
            }
        }
        node[parts[parts.length - 1]] = token;
        return true;
    }

    private async saveVersion(): Promise<void> {
        if (!this.data) {
            return;
        }
        try {
            const data = await post<VersionData>({
                action: "saveVersion", library: this.data.library.id, version: this.data.version.name,
                tokens: JSON.stringify(this.doc)
            });
            this.setData(data);
            this.render();
            notify("Saved " + this.label() + ". Pages using it show the new values.", "success");
        } catch (err) {
            notify("Could not save: " + (err as Error).message, "error");
        }
    }

    private download(): void {
        if (!this.data) {
            return;
        }
        if (this.dirty()) {
            notify("Exporting the saved version; save first to include your changes.", "info");
        }
        location.href = URL_TOKENS + "?library=" + encodeURIComponent(this.data.library.id) + "&version=" + this.data.version.name + "&download=true";
    }

    // ------------------------------------------------------------------ libraries and versions

    private newLibrary(): void {
        const body = field("Title", "<input is='coral-textfield' name='title' placeholder='Brand'>") +
            field("ID", "<input is='coral-textfield' name='id' spellcheck='false' placeholder='brand'>",
                "Lowercase letters, digits, - and _. Sites refer to the library by it; it cannot change.") +
            field("Description", "<input is='coral-textfield' name='description'>") +
            "<p class='twu-Tokens-help'>Start empty, or import a DTCG file as version 1:</p>" + IMPORT_FIELDS;
        const m = modal("New design token library", body, [
            { text: "Cancel" },
            {
                text: "Create", primary: true, handler: async (el) => {
                    const tokens = (await importText(el)).trim();
                    const data = await post<VersionData>({
                        action: "createLibrary", id: inputValue(el, "id").trim(), title: inputValue(el, "title").trim(),
                        description: inputValue(el, "description").trim(), tokens: tokens || "{}"
                    });
                    await this.loadLibraries();
                    this.saved = JSON.stringify(this.doc); // the old version is left as it is
                    this.setData(data);
                    this.view = "tokens";
                    this.selected = null;
                    this.render();
                    notify("Created " + (data.library.title || data.library.id) + " with " + data.items.length + " tokens.", "success");
                }
            }
        ], true);
        const title = m.querySelector<HTMLInputElement>("[name='title']")!;
        const id = m.querySelector<HTMLInputElement>("[name='id']")!;
        let touched = false;
        id.addEventListener("input", () => { touched = true; });
        title.addEventListener("input", () => {
            if (!touched) {
                id.value = title.value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
            }
        });
    }

    /** "New version": a copy of a version, or an import (its changes are shown before it is created). */
    private newVersion(): void {
        const d = this.data;
        if (!d) {
            return;
        }
        const options = d.library.versions.slice().reverse().map((v) =>
            "<option value='" + esc(v.name) + "'" + (v.name === d.version.name ? " selected" : "") + ">" + esc(v.name + (v.title ? " · " + v.title : "")) + "</option>").join("");
        const body =
            "<div class='twu-Tokens-choice'>" +
            "<label><input type='radio' name='mode' value='copy' checked> <strong>New version</strong><span>A copy of an existing version, to edit.</span></label>" +
            "<label><input type='radio' name='mode' value='import'> <strong>New version by import</strong><span>From a DTCG file; you see what changes before it is created.</span></label></div>" +
            field("Based on", "<select name='from' class='twu-Tokens-select'>" + options + "</select>", "Copied, or compared with the import.") +
            field("Title", "<input is='coral-textfield' name='title' placeholder='e.g. Spring refresh'>") +
            field("Description", "<input is='coral-textfield' name='description'>") +
            "<div class='twu-Tokens-importFields' hidden>" + IMPORT_FIELDS + "</div>" +
            "<div class='twu-Tokens-preview'></div>";
        let previewed = "";
        const create = async (el: HTMLElement) => {
            const mode = (el.querySelector<HTMLInputElement>("[name='mode']:checked") || { value: "copy" }).value;
            const from = inputValue(el, "from");
            let tokens: string | undefined;
            if (mode === "import") {
                tokens = (await importText(el)).trim();
                if (!tokens) {
                    throw new Error("Choose a DTCG file or paste its JSON.");
                }
                if (previewed !== from + "\n" + tokens) {
                    await preview(el);
                    return false; // show the changes first; the next click creates
                }
            }
            if (this.dirty() && !w.confirm("Your unsaved changes to " + this.label() + " are not part of the new version. Continue?")) {
                return false;
            }
            const data = await post<VersionData>({
                action: "createVersion", library: d.library.id, from, tokens,
                title: inputValue(el, "title").trim(), description: inputValue(el, "description").trim()
            });
            this.saved = JSON.stringify(this.doc);
            this.setData(data);
            this.view = "tokens";
            this.selected = null;
            this.render();
            notify("Created " + this.label() + ".", "success");
            return true;
        };
        const preview = async (el: HTMLElement) => {
            const tokens = (await importText(el)).trim();
            const from = inputValue(el, "from");
            const changes = await post<Changes>({ action: "previewImport", library: d.library.id, version: from, tokens });
            previewed = from + "\n" + tokens;
            const pane = el.querySelector<HTMLElement>(".twu-Tokens-preview")!;
            pane.innerHTML = "<h3 class='twu-Tokens-previewHead'>Changes from " + esc(changes.from || from) + " to the import</h3>" +
                changesHtml(changes, "The import has the same tokens and values as " + from + ".");
            bindChanges(pane);
            pane.scrollIntoView({ block: "start", behavior: "smooth" });
            const btn = el.querySelector<HTMLElement>(".twu-Tokens-modalFoot [data-i='2']");
            if (btn) {
                btn.textContent = "Create version";
            }
        };
        const m = modal("Create a new version of " + (d.library.title || d.library.id), body, [
            { text: "Cancel" },
            {
                text: "Show changes", handler: async (el) => {
                    if ((el.querySelector<HTMLInputElement>("[name='mode']:checked") || { value: "" }).value !== "import") {
                        throw new Error("Changes are shown for an import; a copy starts with the same tokens.");
                    }
                    await preview(el);
                    return false;
                }
            },
            { text: "Create version", primary: true, handler: create }
        ], true);
        const sync = () => {
            const mode = (m.querySelector<HTMLInputElement>("[name='mode']:checked") || { value: "copy" }).value;
            m.querySelector<HTMLElement>(".twu-Tokens-importFields")!.hidden = mode !== "import";
            m.querySelector<HTMLElement>(".twu-Tokens-modalFoot [data-i='1']")!.hidden = mode !== "import";
            const btn = m.querySelector<HTMLElement>(".twu-Tokens-modalFoot [data-i='2']")!;
            btn.textContent = mode === "import" ? "Review changes" : "Create version";
            if (mode !== "import") {
                m.querySelector<HTMLElement>(".twu-Tokens-preview")!.innerHTML = "";
            }
        };
        const reset = () => {
            previewed = "";
            m.querySelector<HTMLElement>(".twu-Tokens-preview")!.innerHTML = "";
            sync();
        };
        m.querySelectorAll("[name='mode']").forEach((r) => r.addEventListener("change", sync));
        m.querySelectorAll("input[type=file], [name='json'], [name='from']").forEach((x) => x.addEventListener("change", reset));
        sync();
    }

    private renderVersions(body: HTMLElement): void {
        const d = this.data!;
        const lib = d.library;
        body.innerHTML = "<section class='twu-Tokens-card'><h3>Library</h3>" +
            "<div class='twu-Tokens-grid'>" +
            field("Title", "<input is='coral-textfield' name='libTitle' value='" + esc(lib.title) + "'>") +
            field("ID", "<input is='coral-textfield' value='" + esc(lib.id) + "' disabled>") +
            "</div>" + field("Description", "<input is='coral-textfield' name='libDescription' value='" + esc(lib.description) + "'>") +
            "<div class='twu-Tokens-detailActions'><button is='coral-button' data-v='saveLib'>Save library details</button>" +
            "<button is='coral-button' variant='warning' icon='delete' data-v='deleteLib'>Delete library</button></div></section>" +
            "<section class='twu-Tokens-card'><h3>Versions</h3><p class='twu-Tokens-help'>Sites use a fixed version, or \"latest\" (the highest). Every version can be edited.</p>" +
            "<table class='twu-Tokens-table'><thead><tr><th>Version</th><th>Tokens</th><th>Origin</th><th>Created</th><th>Last saved</th><th></th></tr></thead><tbody>" +
            lib.versions.slice().reverse().map((v) =>
                "<tr" + (v.name === d.version.name ? " class='is-current'" : "") + "><td><strong>" + esc(v.name) + "</strong>" + (v.title ? " · " + esc(v.title) : "") +
                (v.name === lib.latest ? " <span class='twu-Tokens-badge'>latest</span>" : "") +
                (v.description ? "<div class='twu-Tokens-diffMeta'>" + esc(v.description) + "</div>" : "") + "</td>" +
                "<td>" + v.tokenCount + "</td><td>" + esc(v.source === "copy" ? "copy of " + (v.basedOn || "") : v.source === "import" ? "import" + (v.basedOn ? " over " + v.basedOn : "") : "new") + "</td>" +
                "<td>" + esc(date(v.created)) + "<div class='twu-Tokens-diffMeta'>" + esc(v.createdBy) + "</div></td>" +
                "<td>" + esc(date(v.modified)) + "<div class='twu-Tokens-diffMeta'>" + esc(v.modifiedBy) + "</div></td>" +
                "<td class='twu-Tokens-rowActions'>" +
                "<button is='coral-button' variant='quiet' icon='edit' data-open='" + esc(v.name) + "' title='Open'></button>" +
                "<button is='coral-button' variant='quiet' icon='compare' data-cmp='" + esc(v.name) + "' title='Compare with " + esc(d.version.name) + "'" + (v.name === d.version.name ? " disabled" : "") + "></button>" +
                "<a is='coral-anchorbutton' variant='quiet' icon='download' title='Export' href='" + URL_TOKENS + "?library=" + encodeURIComponent(lib.id) + "&version=" + v.name + "&download=true'></a>" +
                "<button is='coral-button' variant='quiet' icon='delete' data-del='" + esc(v.name) + "' title='Delete'" + (lib.versions.length < 2 ? " disabled" : "") + "></button>" +
                "</td></tr>").join("") + "</tbody></table></section>";
        body.querySelector("[data-v='saveLib']")!.addEventListener("click", async () => {
            try {
                const res = await post<{ libraries: Library[] }>({
                    action: "updateLibrary", library: lib.id, title: inputValue(body, "libTitle").trim(), description: inputValue(body, "libDescription").trim()
                });
                this.libraries = res.libraries;
                const updated = res.libraries.find((l) => l.id === lib.id);
                if (updated) {
                    d.library = updated;
                    this.lib = updated;
                }
                this.render();
                notify("Library saved.", "success");
            } catch (err) {
                notify("Could not save: " + (err as Error).message, "error");
            }
        });
        body.querySelector("[data-v='deleteLib']")!.addEventListener("click", () =>
            confirmBox("Delete library", "Delete " + (lib.title || lib.id) + " and all its " + lib.versions.length + " versions? Sites that use it lose their tokens: their pages show the references as text. This cannot be undone.", "Delete library", async () => {
                const res = await post<{ libraries: Library[] }>({ action: "deleteLibrary", library: lib.id });
                this.libraries = res.libraries;
                this.data = null;
                this.lib = null;
                this.doc = {};
                this.saved = "{}";
                const next = this.libraries[0];
                if (next) {
                    await this.openVersion(next.id, next.latest || "latest");
                } else {
                    history.replaceState(null, "", location.pathname);
                    this.render();
                }
                notify("Deleted " + (lib.title || lib.id) + ".", "success");
            }));
        body.querySelectorAll<HTMLElement>("[data-open]").forEach((b) => b.addEventListener("click", () => {
            this.view = "tokens";
            this.openVersion(lib.id, b.dataset.open!).catch((err) => notify(err.message, "error"));
        }));
        body.querySelectorAll<HTMLElement>("[data-cmp]").forEach((b) => b.addEventListener("click", () => {
            this.view = "compare";
            this.compareFrom = lib.id + "@" + b.dataset.cmp;
            this.compareTo = lib.id + "@" + d.version.name;
            this.render();
        }));
        body.querySelectorAll<HTMLElement>("[data-del]").forEach((b) => b.addEventListener("click", () => {
            const name = b.dataset.del!;
            confirmBox("Delete version", "Delete " + lib.id + " " + name + "? Sites fixed to it fall back to nothing: pick another version for them. This cannot be undone.", "Delete version", async () => {
                await post({ action: "deleteVersion", library: lib.id, version: name });
                await this.loadLibraries();
                const updated = this.libraries.find((l) => l.id === lib.id)!;
                if (name === d.version.name) {
                    this.saved = JSON.stringify(this.doc);
                }
                await this.openVersion(lib.id, name === d.version.name ? updated.latest || "latest" : d.version.name, true);
                notify("Deleted " + name + ".", "success");
            });
        }));
    }

    // ------------------------------------------------------------------ compare

    private compareFrom = "";
    private compareTo = "";

    private renderCompare(body: HTMLElement): void {
        const d = this.data!;
        const options = (selected: string) => this.libraries.map((l) => "<optgroup label='" + esc(l.title || l.id) + "'>" +
            l.versions.slice().reverse().map((v) => {
                const value = l.id + "@" + v.name;
                return "<option value='" + esc(value) + "'" + (value === selected ? " selected" : "") + ">" + esc((l.title || l.id) + " " + v.name + (v.title ? " · " + v.title : "")) + "</option>";
            }).join("") + "</optgroup>").join("");
        if (!this.compareTo) {
            this.compareTo = d.library.id + "@" + d.version.name;
        }
        if (!this.compareFrom) {
            const prev = d.library.versions.filter((v) => v.number < d.version.number).pop();
            this.compareFrom = prev ? d.library.id + "@" + prev.name : this.compareTo;
        }
        body.innerHTML = "<section class='twu-Tokens-card'><div class='twu-Tokens-compareBar'>" +
            field("From", "<select name='from' class='twu-Tokens-select'>" + options(this.compareFrom) + "</select>") +
            "<button is='coral-button' variant='quiet' icon='switch' data-c='swap' title='Swap'></button>" +
            field("To", "<select name='to' class='twu-Tokens-select'>" + options(this.compareTo) + "</select>") +
            "<button is='coral-button' variant='primary' data-c='run'>Compare</button></div>" +
            "<p class='twu-Tokens-help'>Any two versions of any libraries. A token is matched by its name; \"changed\" means its value, type, alias or description differs.</p>" +
            "<div class='twu-Tokens-compareResult'></div></section>";
        const run = async () => {
            this.compareFrom = inputValue(body, "from");
            this.compareTo = inputValue(body, "to");
            const out = body.querySelector<HTMLElement>(".twu-Tokens-compareResult")!;
            out.innerHTML = "<coral-wait></coral-wait>";
            try {
                const c = await getJson<Changes>(URL_TOKENS + "?from=" + encodeURIComponent(this.compareFrom) + "&to=" + encodeURIComponent(this.compareTo));
                out.innerHTML = "<h3 class='twu-Tokens-previewHead'>" + esc(c.from) + " → " + esc(c.to) + "</h3>" + changesHtml(c, "No differences: the same tokens with the same values.");
                bindChanges(out);
            } catch (err) {
                out.innerHTML = "<coral-alert variant='error'><coral-alert-content>" + esc((err as Error).message) + "</coral-alert-content></coral-alert>";
            }
        };
        body.querySelector("[data-c='run']")!.addEventListener("click", run);
        body.querySelector("[data-c='swap']")!.addEventListener("click", () => {
            const from = body.querySelector<HTMLSelectElement>("[name='from']")!;
            const to = body.querySelector<HTMLSelectElement>("[name='to']")!;
            const v = from.value;
            from.value = to.value;
            to.value = v;
            run();
        });
        body.querySelectorAll("select").forEach((s) => s.addEventListener("change", run));
        run();
    }
}

function boot(): void {
    const root = document.getElementById("twu-tokens-app");
    if (!root || root.hasAttribute("data-twu-started")) {
        return;
    }
    root.setAttribute("data-twu-started", "");
    new TokensApp(root).start();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
} else {
    boot();
}
