/*
 * Tools > Content Projects (dist/twu-content-projects.js), on /apps/touch-ui-plus/content-projects/content/console.html:
 * the projects, the components and pages in them, a search over all of it, and applying a project to other pages after a
 * look at what changes. Everything is stored by the core bundle (ContentProjectsServlet).
 */
import css from "./console.css?inline";
import { drawBlank, drawConsole, drawSidePanel, headerHtml } from "@shared/console";
import {
    addStyles, apply, bindCopy, bindDiff, button, changeHtml, check, chosen, commonStyles, date, diffHtml, esc, failed, field, fieldValuesHtml, get, inputValue,
    isChecked, modal, newProject, notify, plural, post, preview, projectFields, projects, toClipboard, URL_PROJECTS
} from "./common";
import { entryMatches, fieldText, wordsIn } from "./model";
import type { Deployment, Entry, Item, Preview, Project, ProjectInfo } from "./model";

const ALL = "*";
type View = "components" | "pages" | "deployments";

let root: HTMLElement;
let main: HTMLElement;
let list: ProjectInfo[] = [];
let active = ALL;
let project: Project | null = null;
let entries: Entry[] = [];
let view: View = "components";
let query = "";
/** Drawn again after a change with the same components open. */
const opened = new Set<string>();

// ------------------------------------------------------------------ loading

async function load(id: string): Promise<void> {
    list = await projects();
    active = id !== ALL && list.some((p) => p.id === id) ? id : ALL;
    if (active === ALL) {
        project = null;
        entries = list.length ? (await get<{ entries: Entry[] }>({ entries: "true" })).entries : [];
    } else {
        show(await get<Project>({ project: active }));
        return;
    }
    draw();
}

function show(p: Project): void {
    project = p;
    active = p.id;
    entries = p.entries;
    list = list.filter((x) => x.id !== p.id).concat(p).sort((a, b) => String(b.modified).localeCompare(String(a.modified)));
    draw();
}

function open(id: string): void {
    query = "";
    view = "components";
    opened.clear();
    load(id).catch(failed);
}

// ------------------------------------------------------------------ the page

function draw(): void {
    history.replaceState(null, "", active === ALL ? window.location.pathname : "#" + active);
    drawSidePanel(root, {
        title: "Projects",
        items: (list.length ? [{ id: ALL, title: "All projects", note: "Search everything" }] : []).concat(list.map((p) =>
            ({ id: p.id, title: p.title, note: plural(p.components, "component") + " · " + plural(p.pages, "page") }))),
        active,
        empty: "No projects yet",
        add: "New project"
    }, { open, add: create });
    if (!list.length) {
        drawBlank(main, "Collect the changes of a feature", "A content project holds values of components from any number of pages. " +
            "Fill it from the page editor: open a dialog, choose the copy icon in its header, select fields and add them to a project. " +
            "Then compare it with other pages, or with another environment, and apply it there.", "New project", create);
        return;
    }
    const p = project;
    main.innerHTML = (p ? headerHtml(esc(p.title), (p.description ? esc(p.description) + "<br>" : "") + "Changed " + esc(date(p.modified)) + " by " + esc(p.modifiedBy),
        button("Edit", "data-do='edit'") + button("Copy", "data-do='copy' title='Copy the project, to paste it on another AEM'") + button("Export", "data-do='export'") + button("Delete", "data-do='delete'") +
        button("Deploy…", "data-do='deploy'" + (p.entries.length ? "" : " disabled"), "cta"))
        : headerHtml("All projects", "Properties, components and pages of every project", "")) +
        "<div class='twu-Projects-tools'><div class='twu-Projects-tabs' role='tablist'></div>" +
        "<input type='search' class='twu-Projects-input' name='q' placeholder='Search properties, components and pages' aria-label='Search properties, components and pages'></div>" +
        "<div class='twu-Projects-body'></div>";
    const search = main.querySelector<HTMLInputElement>("[name=q]")!;
    search.value = query;
    search.addEventListener("input", () => {
        query = search.value;
        drawBody();
    });
    main.querySelectorAll<HTMLElement>(".twu-Console-actions [data-do]").forEach((b) => b.addEventListener("click", () => {
        ({ edit, copy: () => copyProject().catch(failed), export: download, delete: remove, deploy: () => deploy(project!.entries) } as Record<string, () => void>)[b.dataset.do!]();
    }));
    drawBody();
}

function found(): Entry[] {
    return entries.filter((e) => !query.trim() || entryMatches(e, query.trim()));
}

function pagesOf(all: Entry[]): Map<string, Entry[]> {
    const out = new Map<string, Entry[]>();
    all.forEach((e) => out.set(e.page, (out.get(e.page) || []).concat(e)));
    return out;
}

function drawBody(): void {
    const all = found();
    const pages = pagesOf(all);
    const tabs: [View, string, number][] = [["components", "Components", all.length], ["pages", "Pages", pages.size]];
    if (project) {
        tabs.push(["deployments", "Deployments", project.deployments.length]);
    }
    const bar = main.querySelector<HTMLElement>(".twu-Projects-tabs")!;
    bar.innerHTML = tabs.map(([id, title, n]) => "<button type='button' role='tab' data-view='" + id + "' aria-selected='" + (id === view) + "'>" +
        title + " <span>" + n + "</span></button>").join("");
    bar.querySelectorAll<HTMLElement>("[data-view]").forEach((b) => b.addEventListener("click", () => {
        view = b.dataset.view as View;
        drawBody();
        bar.querySelector<HTMLElement>("[aria-selected=true]")!.focus();
    }));
    const body = main.querySelector<HTMLElement>(".twu-Projects-body")!;
    if (view === "deployments" && project) {
        body.innerHTML = deploymentsHtml(project);
        bindDeployments(body, project);
        return;
    }
    if (!all.length) {
        body.innerHTML = "<p class='twu-Projects-none'>" + (query.trim() ? "Nothing matches the search."
            : "Nothing here yet. In the page editor, open a dialog and use the copy icon in its header to add fields to " + (project ? "this project." : "a project.")) + "</p>";
        return;
    }
    body.innerHTML = view === "components" ? all.map((e) => entryHtml(e, true)).join("")
        : Array.from(pages).map(([page, on]) => "<section class='twu-Projects-page'><h3>" + esc(on[0].pageTitle || page) + " <span>" + plural(on.length, "component") +
            "</span></h3><p>" + pageLink(on[0]) + "</p>" + on.map((e) => entryHtml(e, false)).join("") + "</section>").join("");
    body.querySelectorAll<HTMLDetailsElement>("details[data-entry]").forEach((d) => d.addEventListener("toggle", () => {
        // not what the search opened
        if (!query.trim()) {
            opened[d.open ? "add" : "delete"](d.dataset.entry!);
        }
    }));
    body.querySelectorAll<HTMLElement>("[data-do]").forEach((b) => b.addEventListener("click", (event) => {
        event.preventDefault();
        const e = entries.filter((x) => x.id === b.closest<HTMLElement>("[data-entry]")!.dataset.entry)[0];
        if (b.dataset.do === "deploy") {
            deploy([e]);
        } else if (b.dataset.do === "refresh") {
            refresh(e);
        } else {
            take(e, b.dataset.field);
        }
    }));
}

function pageLink(e: Entry): string {
    return e.exists ? "<a href='/editor.html" + esc(encodeURI(e.page)) + ".html' target='_blank'>" + esc(e.page) + "</a>"
        : "<code class='twu-Projects-path'>" + esc(e.page) + "</code>";
}

function entryHtml(e: Entry, withPage: boolean): string {
    const q = query.trim();
    const hits = q ? e.fields.filter((f) => wordsIn(fieldText(f), q)) : [];
    const fields = hits.length ? hits : e.fields;
    const changed = e.states ? e.fields.filter((f) => e.states![f.name] === "changed").length : 0;
    const state = !e.exists ? "<span class='twu-Projects-kind'>not on this server</span>"
        : changed ? "<span class='twu-Projects-kind is-changed'>" + plural(changed, "field") + (changed === 1 ? " differs" : " differ") + " from the page</span>"
        : "<span class='twu-Projects-kind is-added'>same as the page</span>";
    return "<details class='twu-Projects-item' data-entry='" + esc(e.id) + "'" + (opened.has(e.id) || q ? " open" : "") + "><summary><span class='twu-Projects-itemText'>" +
        "<strong>" + esc(e.title) + "</strong> <code class='twu-Projects-path'>" + esc(e.type) + "</code>" +
        "<span class='twu-Projects-muted'>" + (withPage ? esc(e.pageTitle || e.page) + " · " : "") + plural(e.fields.length, "field") +
        (project ? "" : " · " + esc(e.projectTitle)) + "</span></span>" + state + "</summary><div class='twu-Projects-itemBody'>" +
        "<p class='twu-Projects-muted'>" + (withPage ? pageLink(e) + "<br>" : "") + "<code class='twu-Projects-path'>" + esc(e.path) + "</code><br>Copied " + esc(date(e.modified)) + " by " + esc(e.modifiedBy) +
        (e.origin && e.origin !== window.location.origin ? " from " + esc(e.origin) : "") + "</p>" +
        "<table class='twu-Projects-fields'><thead><tr><th>Property</th><th>Value</th><th>On the page</th><th></th></tr></thead><tbody>" + fields.map((f) =>
            "<tr><td><strong>" + esc(f.label) + "</strong><code class='twu-Projects-path'>" + esc(f.name) + "</code></td><td>" + fieldValuesHtml(f, true) + "</td><td>" +
            (!e.states ? "—" : e.states[f.name] === "same" ? "same" : "<span class='twu-Projects-kind is-changed'>different</span>") + "</td><td>" +
            (project ? "<button type='button' class='twu-Projects-remove' data-do='remove' data-field='" + esc(f.name) + "' title='Remove from the project' aria-label='Remove " + esc(f.label) + " from the project'>×</button>" : "") +
            "</td></tr>").join("") + "</tbody></table>" +
        (e.applied.length ? "<p class='twu-Projects-muted'>Applied to</p><ul class='twu-Projects-applied'>" + e.applied.map((a) => "<li><code class='twu-Projects-path'>" + esc(a.path) +
            "</code> " + plural(a.names.length, "field") + ", " + esc(date(a.at)) + " by " + esc(a.by) + "</li>").join("") + "</ul>" : "") +
        "<p class='twu-Projects-itemFoot'>" + button("Deploy…", "data-do='deploy'") + (project ? (e.exists ? button("Update from the page", "data-do='refresh'") : "") +
            button("Remove", "data-do='remove'") : "") + "</p></div></details>";
}

function deploymentsHtml(p: Project): string {
    if (!p.deployments.length) {
        return "<p class='twu-Projects-none'>This project was not applied to any page yet.</p>";
    }
    return "<table class='twu-Projects-fields twu-Projects-deployments'><thead><tr><th>When</th><th>What</th><th>Pages</th><th></th></tr></thead><tbody>" + p.deployments.map((d) =>
        "<tr data-deployment='" + esc(d.id || "") + "'><td>" + esc(date(d.at)) + "<span class='twu-Projects-muted'>" + esc(d.by) + "</span></td><td>" +
        (d.rollbackOf ? "<strong>Roll back</strong> of " + esc(date(d.rollbackOfAt!)) + ": " : "") + plural(d.fields, "field") + " of " + plural(d.components, "component") +
        (d.rolledBack ? "<span class='twu-Projects-kind is-" + (d.rolledBack.partly ? "changed" : "removed") + "'>" + (d.rolledBack.partly ? "partly rolled back " : "rolled back ") +
            esc(date(d.rolledBack.at)) + " by " + esc(d.rolledBack.by) + "</span>" : "") + "</td><td>" +
        d.pages.map((page) => "<a href='/editor.html" + esc(encodeURI(page)) + ".html' target='_blank'>" + esc(page) + "</a>").join("<br>") + "</td><td>" +
        (d.id ? button("Backup", "data-do='backup' aria-expanded='false'") + button("Roll back…", "data-do='rollback'")
            : "<span class='twu-Projects-muted'>No backup: it was deployed before backups were kept</span>") + "</td></tr>").join("") + "</tbody></table>";
}

function bindDeployments(body: HTMLElement, p: Project): void {
    body.querySelectorAll<HTMLElement>("[data-do]").forEach((b) => b.addEventListener("click", () => {
        const row = b.closest<HTMLElement>("[data-deployment]")!;
        const d = p.deployments.filter((x) => x.id === row.dataset.deployment)[0];
        (b.dataset.do === "rollback" ? rollBack(p, d) : toggleBackup(p, d, row, b)).catch(failed);
    }));
}

async function backup(p: Project, d: Deployment): Promise<Preview[]> {
    return (await get<{ items: Preview[] }>({ project: p.id, deployment: d.id! })).items;
}

/** The values that a deployment replaced, below its row. */
async function toggleBackup(p: Project, d: Deployment, row: HTMLElement, b: HTMLElement): Promise<void> {
    if (row.nextElementSibling?.matches(".twu-Projects-backup")) {
        row.nextElementSibling.remove();
        b.setAttribute("aria-expanded", "false");
        return;
    }
    const items = await backup(p, d);
    if (row.nextElementSibling?.matches(".twu-Projects-backup")) {
        return;
    }
    const tr = document.createElement("tr");
    tr.className = "twu-Projects-backup";
    tr.innerHTML = "<td colspan='4'>" + items.map((item) => {
        const changed = item.fields.filter((f) => f.replaced!.length);
        return "<section><p><strong>" + esc(item.title) + "</strong> <span class='twu-Projects-muted'>" + esc(item.pageTitle || item.page) + "</span><br><code class='twu-Projects-path'>" + esc(item.target) + "</code></p>" +
            (changed.length ? changed.map((f) => "<h4>" + esc(f.label) + "</h4>" + changeHtml(f.replaced!, f.name, "Before", "Deployed")).join("") : "<p class='twu-Projects-muted'>Nothing was replaced: it had these values already.</p>") + "</section>";
    }).join("") + "</td>";
    row.after(tr);
    b.setAttribute("aria-expanded", "true");
}

/** Compare the pages with the backup of a deployment, and put back what is chosen. */
async function rollBack(p: Project, d: Deployment): Promise<void> {
    const items = await backup(p, d);
    main.innerHTML = headerHtml("Roll back the " + (d.rollbackOf ? "roll back" : "deployment") + " of " + esc(date(d.at)),
        plural(d.fields, "field") + " of " + plural(d.components, "component") + ", by " + esc(d.by), button("Back", "data-do='back'") + button("Roll back", "data-do='apply' disabled", "warning")) +
        "<div class='twu-Projects-body'><p class='twu-Projects-help'>Untick what should stay as it is. Values that were changed again after the deployment are not ticked.</p>" +
        diffHtml(items, { create: false, targets: false, after: "After the roll back" }) + "</div>";
    const body = main.querySelector<HTMLElement>(".twu-Projects-body")!;
    const go = main.querySelector<HTMLButtonElement>("[data-do=apply]")!;
    bindDiff(body, (n) => {
        go.disabled = !n;
        go.querySelector("coral-button-label, span")?.replaceChildren(n ? "Roll back " + plural(n, "field") : "Roll back");
    });
    main.querySelector("[data-do=back]")!.addEventListener("click", draw);
    go.addEventListener("click", () => {
        const what = chosen(body, items);
        const pages = Array.from(new Set(what.map((item) => item.page)));
        const deleted = what.filter((item) => item.fields.some((f) => f.name[0] === ":" && f.kind === "removed")).length;
        modal("Roll back?", "<p>" + plural(what.reduce((n, item) => n + item.names.length, 0), "field") + " of " + plural(what.length, "component") + " on " + plural(pages.length, "page") +
            " get back the values from before the deployment:</p><ul class='twu-Projects-applied'>" + pages.map((page) => "<li><code class='twu-Projects-path'>" + esc(page) + "</code></li>").join("") + "</ul>" +
            (deleted ? "<p><strong>" + plural(deleted, "component") + " that the deployment added " + (deleted === 1 ? "is" : "are") + " removed from the page.</strong></p>" : "") +
            "<p>What is replaced is backed up too, so this can be rolled back as well. The pages are not published.</p>", [{ text: "Cancel" }, {
            text: "Roll back", variant: "warning", run: async () => {
                const done = (await post<{ items: Preview[] }>({ action: "rollback", project: p.id, deployment: d.id,
                    items: JSON.stringify(what.map((item) => ({ component: item.component, names: item.names }))) })).items;
                const left = done.filter((x) => !x.applied).length;
                notify(plural(done.length - left, "component") + " rolled back" + (left ? ", " + left + " could not be" : ""), left ? "error" : "success");
                await load(p.id);
            }
        }]);
    });
}

// ------------------------------------------------------------------ changing a project

function create(): void {
    newProject(undefined, (p) => {
        query = "";
        view = "components";
        show(p);
    });
}

function edit(): void {
    const p = project!;
    modal("Edit project", projectFields(p.title, p.description), [{ text: "Cancel" }, {
        text: "Save", variant: "cta", run: async (el) =>
            show(await post<Project>({ action: "update", project: p.id, title: inputValue(el, "title"), description: inputValue(el, "description") }))
    }]);
}

function remove(): void {
    const p = project!;
    modal("Delete \"" + p.title + "\"?", "<p>The project, its deployments and their backups are deleted. Pages it was applied to stay as they are, and can no longer be rolled back here.</p>", [{ text: "Cancel" }, {
        text: "Delete", variant: "warning", run: async () => {
            await post({ action: "delete", project: p.id });
            await load(ALL);
        }
    }]);
}

function take(e: Entry, name: string | undefined): void {
    const what = name ? e.fields.filter((f) => f.name === name)[0].label + " of " + e.title : e.title;
    modal("Remove from the project?", "<p>" + esc(what) + " is taken out of \"" + esc(project!.title) + "\". The page stays as it is.</p>", [{ text: "Cancel" }, {
        text: "Remove", variant: "warning", run: async () => show(await post<Project>({ action: "remove", project: e.project, entry: e.id, field: name }))
    }]);
}

function refresh(e: Entry): void {
    modal("Update from the page?", "<p>The project's values of " + esc(e.title) + " are replaced with what is on " + esc(e.pageTitle || e.page) + " now.</p>", [{ text: "Cancel" }, {
        text: "Update", variant: "cta", run: async () => show(await post<Project>({ action: "refresh", project: e.project, entry: e.id }))
    }]);
}

function download(): void {
    const a = document.createElement("a");
    a.href = URL_PROJECTS + "?project=" + encodeURIComponent(project!.id) + "&download=true";
    a.download = project!.id + ".content-project.json";
    a.click();
}

/** The project as text on the clipboard: what an exported file holds. */
async function copyProject(): Promise<void> {
    const p = project!;
    const json = JSON.stringify(await get({ project: p.id, download: "true" }));
    if (await toClipboard(json)) {
        notify("\"" + p.title + "\" copied. Choose Paste in Content Projects of the other AEM.");
        return;
    }
    const el = modal("Copy the project", "<p>The browser does not allow copying here. Press Ctrl+C (⌘C), then choose Paste in Content Projects of the other AEM.</p>" +
        "<textarea class='twu-Projects-input' name='text' rows='8' readonly aria-label='The project'></textarea>", [{ text: "Close" }]);
    const area = el.querySelector("textarea")!;
    area.value = json;
    area.select();
}

interface Exported {
    id: string;
    title: string;
    entries: { path: string }[];
}

/** A project that was copied, or a message why the text is none. */
function parseProject(text: string): Exported {
    let json: any = null;
    try {
        json = JSON.parse(text.trim());
    } catch { /* other text */ }
    if (json?.touchUiPlus === "content-project" && typeof json.id === "string" && json.title && Array.isArray(json.entries)) {
        return json;
    }
    throw new Error(json?.touchUiPlus ? "These are fields copied from a dialog. Paste them in the page editor, in the Content projects panel." : "This is not a copied content project");
}

const WHEN_THERE = "<select name='mode' class='twu-Projects-input'><option value='replace'>Replace what is in it</option><option value='copy'>Keep both</option></select>";

async function pasteProject(text?: string): Promise<void> {
    if (text === undefined) {
        try {
            text = await navigator.clipboard.readText();
            parseProject(text);
        } catch { // not allowed, not https, or something else was copied: ask for it
            modal("Paste a project", "<p>Open the project in Content Projects of the other AEM and choose Copy. Then press Ctrl+V (⌘V) here.</p>" +
                "<textarea class='twu-Projects-input' name='text' rows='8' aria-label='The copied project' spellcheck='false'></textarea>", [{ text: "Cancel" }, {
                text: "Continue", variant: "cta", run: (el) => confirmPaste(el.querySelector<HTMLTextAreaElement>("[name=text]")!.value)
            }]);
            return;
        }
    }
    await confirmPaste(text);
}

/** Say what is about to be added, and what happens to a project that is here already. */
async function confirmPaste(text: string): Promise<void> {
    const copied = parseProject(text);
    const there = (await projects()).filter((p) => p.id === copied.id)[0];
    const pages = new Set(copied.entries.map((e) => String(e.path).replace(/\/jcr:content.*$/, "")));
    const show = () => modal("Paste \"" + copied.title + "\"?", "<p>" + plural(copied.entries.length, "component") + " of " + plural(pages.size, "page") + ". No page is changed until you deploy it.</p>" +
        (there ? field("This server has the project \"" + there.title + "\" already", WHEN_THERE, "Its deployments and their backups stay") : ""), [{ text: "Cancel" }, {
        text: "Paste", variant: "cta", run: (el) => addProject(text, inputValue(el, "mode") || undefined, "pasted")
    }]);
    // after the window it was asked in has closed
    setTimeout(show, 0);
}

async function addProject(json: string, mode: string | undefined, how: string): Promise<void> {
    const p = await post<Project>({ action: "import", json, mode });
    query = "";
    view = "components";
    show(p);
    notify("\"" + p.title + "\" " + how + ". Deploy it to compare it with the pages here.");
}

function importProject(): void {
    modal("Import a project", field("File", "<input type='file' accept='.json,application/json'>", "A project that was exported here or on another server (.content-project.json)") +
        field("When this server has the project already", WHEN_THERE),
    [{ text: "Cancel" }, {
        text: "Import", variant: "cta", run: async (el) => {
            const file = el.querySelector<HTMLInputElement>("input[type=file]")!.files?.[0];
            if (!file) {
                throw new Error("Choose a file");
            }
            await addProject(await text(file), inputValue(el, "mode"), "imported");
        }
    }]);
}

function text(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
    });
}

// ------------------------------------------------------------------ deploying

/** The page all of the pages are below, or the only one. */
export function commonRoot(pages: string[]): string {
    let parts = (pages[0] || "").split("/");
    pages.forEach((page) => {
        const other = page.split("/");
        parts = parts.filter((part, i) => parts.slice(0, i + 1).every((p, j) => p === other[j]));
    });
    return parts.join("/");
}

export function moved(path: string, from: string, to: string): string {
    return path === from || path.indexOf(from + "/") === 0 ? to + path.slice(from.length) : path;
}

function deploy(what: Entry[]): void {
    const from = commonRoot(what.map((e) => e.page));
    const overrides = new Map<number, string>();
    let latest = 0;
    main.innerHTML = headerHtml("Deploy " + esc(what.length === 1 ? what[0].title : project ? "\"" + project.title + "\"" : plural(what.length, "component")),
        plural(what.length, "component") + " from " + esc(from), button("Back", "data-do='back'") + button("Apply", "data-do='apply' disabled", "cta")) +
        "<form class='twu-Projects-deploy'><div class='twu-Projects-roots'>" +
        field("From", "<input name='from' class='twu-Projects-input' value='" + esc(from) + "' spellcheck='false'>", "The page or site the values were copied from") +
        field("To", "<input name='to' class='twu-Projects-input' value='" + esc(from) + "' list='twu-projects-paths' autocomplete='off' spellcheck='false'><datalist id='twu-projects-paths'></datalist>",
            "The same path compares with the pages where they are; another one with the pages below it") + button("Compare", "data-do='compare'") + "</div>" +
        "<div class='twu-Projects-options'>" + check("links", "Change links below “From” to “To”", true) + check("create", "Add components that are missing", false) +
        check("versions", "Save a version of every page first", true) + "</div>" +
        "<p class='twu-Projects-help'>For another environment, export the project, import it in that environment's Content Projects and deploy it there.</p></form>" +
        "<div class='twu-Projects-body' aria-live='polite'></div>";
    const body = main.querySelector<HTMLElement>(".twu-Projects-body")!;
    const go = main.querySelector<HTMLButtonElement>("[data-do=apply]")!;
    const roots = () => ["from", "to"].map((name) => inputValue(main, name).replace(/\/+$/, "").replace(/\.html$/, ""));
    const items = (): Item[] => what.map((e, i) => ({ project: e.project, entry: e.id, target: overrides.get(i) || moved(e.path, roots()[0], roots()[1]) }));
    const options = (): Record<string, string> => ({
        create: String(isChecked(main, "create")), versions: String(isChecked(main, "versions")),
        ...(isChecked(main, "links") && roots()[0] !== roots()[1] ? { linksFrom: roots()[0], linksTo: roots()[1] } : {})
    });
    const compare = async () => {
        const mine = ++latest;
        go.disabled = true;
        body.innerHTML = "<p class='twu-Projects-none'>Comparing…</p>";
        const all = items();
        let previews;
        try {
            previews = await preview(all, options());
        } catch (err) {
            if (mine === latest) {
                body.innerHTML = "<p class='twu-Projects-none'>" + esc((err as Error).message) + "</p>";
            }
            return;
        }
        if (mine !== latest) {
            return;
        }
        body.innerHTML = diffHtml(previews, { create: isChecked(main, "create"), targets: true });
        bindDiff(body, (n) => {
            go.disabled = !n;
            go.querySelector("coral-button-label, span")?.replaceChildren(n ? "Apply " + plural(n, "field") : "Apply");
        });
        body.querySelectorAll<HTMLInputElement>("[data-target]").forEach((input) => input.addEventListener("change", () => {
            overrides.set(Number(input.closest<HTMLElement>("[data-item]")!.dataset.item), input.value.trim());
            compare();
        }));
        go.onclick = () => confirm(chosen(body, all));
    };
    const confirm = (chosenItems: Item[]) => {
        const fields = chosenItems.reduce((n, item) => n + item.names!.length, 0);
        const pages = new Set(chosenItems.map((item) => item.target.replace(/\/jcr:content.*$/, "")));
        modal("Apply the changes?", "<p>" + plural(fields, "field") + " of " + plural(chosenItems.length, "component") + " on " + plural(pages.size, "page") + ":</p><ul class='twu-Projects-applied'>" +
            Array.from(pages).map((p) => "<li><code class='twu-Projects-path'>" + esc(p) + "</code></li>").join("") + "</ul>" +
            "<p>The values that are replaced are backed up with the project, to roll back in its Deployments.</p>" +
            (isChecked(main, "versions") ? "<p>A version of each page is saved first too.</p>" : "") +
            "<p>The pages are not published.</p>", [{ text: "Cancel" }, {
            text: "Apply", variant: "cta", run: async () => {
                const done = await apply(chosenItems, options());
                const left = done.filter((d) => !d.applied).length;
                notify(plural(done.length - left, "component") + " changed" + (left ? ", " + left + " could not be" : ""), left ? "error" : "success");
                view = project ? "deployments" : "components";
                await load(active);
            }
        }]);
    };
    main.querySelector("[data-do=back]")!.addEventListener("click", draw);
    main.querySelector("[data-do=compare]")!.addEventListener("click", compare);
    const form = main.querySelector<HTMLFormElement>("form")!;
    form.addEventListener("submit", (e) => {
        e.preventDefault();
        compare();
    });
    form.addEventListener("change", (e) => {
        if ((e.target as HTMLInputElement).type !== "checkbox") {
            overrides.clear();
        }
        if ((e.target as HTMLInputElement).name !== "versions") {
            compare();
        }
    });
    suggest(form.querySelector<HTMLInputElement>("[name=to]")!, form.querySelector("datalist")!);
    compare();
}

/** Offer the pages below the path that is being typed. */
function suggest(input: HTMLInputElement, options: HTMLDataListElement): void {
    let parent: string | null = null;
    const fill = async () => {
        const now = input.value.slice(0, input.value.lastIndexOf("/")) || "/content";
        if (now === parent || !/^\/content(?:\/|$)/.test(now)) {
            return;
        }
        parent = now;
        const params = new URLSearchParams({ path: now, "path.flat": "true", type: "cq:Page", "p.limit": "100", "p.hits": "selective", "p.properties": "jcr:path jcr:content/jcr:title" });
        const res = await fetch("/bin/querybuilder.json?" + params, { credentials: "same-origin" }).catch(() => null);
        const hits: any[] = res && res.ok ? (await res.json()).hits || [] : [];
        if (now === parent) {
            options.innerHTML = hits.map((h) => "<option value='" + esc(h["jcr:path"]) + "'>" + esc(h["jcr:content"]?.["jcr:title"] || "") + "</option>").join("");
        }
    };
    input.addEventListener("focus", fill);
    input.addEventListener("input", fill);
}

// ------------------------------------------------------------------ start

function start(): void {
    const el = document.getElementById("twu-projects-app");
    if (!el) {
        return;
    }
    root = el;
    commonStyles();
    addStyles("twu-projects-console", css);
    main = drawConsole(root);
    bindCopy(root);
    document.getElementById("twu-projects-new")?.addEventListener("click", create);
    document.getElementById("twu-projects-import")?.addEventListener("click", importProject);
    document.getElementById("twu-projects-paste")?.addEventListener("click", () => pasteProject().catch(failed));
    document.addEventListener("paste", (e) => {
        const text = e.clipboardData?.getData("text/plain") || "";
        // not into a field; other text is not meant for this page
        if (!(e.target as Element).closest?.("input, textarea, [contenteditable]") && !document.querySelector(".twu-Projects-modal") && /"touchUiPlus"/.test(text)) {
            e.preventDefault();
            pasteProject(text).catch(failed);
        }
    });
    load(decodeURIComponent(window.location.hash.slice(1)) || ALL).catch((err) => {
        main.innerHTML = "<p class='twu-Projects-none'>" + esc((err as Error).message) + "</p>";
    });
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
} else {
    start();
}
