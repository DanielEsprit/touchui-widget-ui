/**
 * The frame of a Tools > Touch UI + Plus console, the same in every product: a side panel with everything that was
 * created, and the open one next to it (a header with its actions, then whatever the product shows).
 * Compiled into each console's bundle; console.css has the styles.
 */
import css from "./console.css?inline";

const STYLE_ID = "twu-console-styles";

/** One entry of the side panel. Texts are escaped here. */
export interface SideItem {
    id: string;
    title: string;
    /** The line under the title. */
    note: string;
    /** What the entry holds (a library's versions); shown while it is open. */
    children?: SideChild[];
}

export interface SideChild {
    id: string;
    title: string;
    badge?: string;
}

export interface SidePanel {
    /** What the entries are: "Libraries". */
    title: string;
    items: SideItem[];
    /** The open entry, and the open child in it. */
    active?: string | null;
    activeChild?: string | null;
    /** Shown instead of the list when there is nothing yet. */
    empty: string;
    /** The text of the button that creates one. */
    add: string;
}

export interface SideHandlers {
    open(id: string): void;
    openChild?(id: string, child: string): void;
    add(): void;
}

function esc(value: unknown): string {
    return String(value === undefined || value === null ? "" : value)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function badge(text: string): string {
    return "<span class='twu-Console-badge'>" + esc(text) + "</span>";
}

/** Draw the frame into `root` and return its main part, to be filled by the console. */
export function drawConsole(root: HTMLElement): HTMLElement {
    if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = css;
        document.head.appendChild(style);
    }
    root.innerHTML = "<div class='twu-Console'><aside class='twu-Console-side'></aside><main class='twu-Console-main'></main></div>";
    return root.querySelector<HTMLElement>(".twu-Console-main")!;
}

/** Draw the side panel of a console drawn with drawConsole (again, whenever the list or what is open changes). */
export function drawSidePanel(root: HTMLElement, panel: SidePanel, on: SideHandlers): void {
    const side = root.querySelector<HTMLElement>(".twu-Console-side")!;
    side.setAttribute("aria-label", panel.title);
    const current = (yes: boolean) => yes ? " is-active' aria-current='true'" : "'";
    side.innerHTML = "<h2 class='twu-Console-sideHead'>" + esc(panel.title) + "</h2>" +
        (panel.items.length ? "<ul class='twu-Console-items'>" + panel.items.map((item) => {
            const active = item.id === panel.active;
            return "<li class='twu-Console-item" + (active ? " is-active" : "") + "'>" +
                "<button type='button' class='twu-Console-itemHead" + current(active) + " data-item='" + esc(item.id) + "'>" +
                "<span class='twu-Console-itemTitle'>" + esc(item.title) + "</span>" +
                "<span class='twu-Console-itemNote'>" + esc(item.note) + "</span></button>" +
                (active && item.children ? "<ul class='twu-Console-children'>" + item.children.map((child) =>
                    "<li><button type='button' class='twu-Console-child" + current(child.id === panel.activeChild) +
                    " data-item='" + esc(item.id) + "' data-child='" + esc(child.id) + "'><span>" + esc(child.title) + "</span>" +
                    (child.badge ? badge(child.badge) : "") + "</button></li>").join("") + "</ul>" : "") + "</li>";
        }).join("") + "</ul>" : "<p class='twu-Console-empty'>" + esc(panel.empty) + "</p>") +
        "<button is='coral-button' type='button' icon='add' class='twu-Console-add'>" + esc(panel.add) + "</button>";
    side.querySelectorAll<HTMLElement>("[data-item]").forEach((button) => button.addEventListener("click", () => {
        const id = button.dataset.item!;
        if (button.dataset.child !== undefined) {
            on.openChild?.(id, button.dataset.child);
        } else if (id !== panel.active) {
            on.open(id);
        }
    }));
    side.querySelector(".twu-Console-add")!.addEventListener("click", () => on.add());
}

/** The main part before anything was created. `html` is markup. */
export function drawBlank(main: HTMLElement, title: string, html: string, add: string, onAdd: () => void): void {
    main.innerHTML = "<div class='twu-Console-blank'><h2>" + esc(title) + "</h2><p>" + html + "</p>" +
        "<button is='coral-button' type='button' variant='cta' icon='add' class='twu-Console-blankAdd'>" + esc(add) + "</button></div>";
    main.querySelector(".twu-Console-blankAdd")!.addEventListener("click", onAdd);
}

/** The header of what is open: `title`, `meta` and `actions` are markup. */
export function headerHtml(title: string, meta: string, actions: string): string {
    return "<header class='twu-Console-head'><div class='twu-Console-headText'><h2 class='twu-Console-title'>" + title + "</h2>" +
        "<p class='twu-Console-meta'>" + meta + "</p></div><div class='twu-Console-actions'>" +
        "<span class='twu-Console-dirty' hidden>Unsaved changes</span>" + actions + "</div></header>";
}

export function showUnsaved(root: HTMLElement, unsaved: boolean): void {
    const flag = root.querySelector<HTMLElement>(".twu-Console-dirty");
    if (flag) {
        flag.hidden = !unsaved;
    }
}
