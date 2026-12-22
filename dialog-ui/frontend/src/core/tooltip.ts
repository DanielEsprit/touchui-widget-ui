/*
 * Rich field tooltips
 *
 * A field's help is either the plain fieldDescription property (Granite's flat text tooltip) or a
 * "fieldDescription" child node of the field, which adds a title, an image and a call to action:
 *
 *   <title sling:resourceType="granite/ui/components/coral/foundation/form/textfield" ...>
 *       <fieldDescription jcr:primaryType="nt:unstructured"
 *           title="Page title"
 *           description="Shown as the H1 of the page."
 *           image="/content/dam/site/help/title.png"
 *           imageAlt="Where the title appears"
 *           ctaLabel="Read the style guide"
 *           ctaLink="/content/site/en/style-guide"
 *           ctaTarget="_blank"
 *           placement="left"/>
 *   </title>
 *
 * The dialog resolver writes it to the JSON normalised (aliases resolved, "imageSrc" and
 * "ctaHref" added, "twu:tooltip": true). A dialog loaded from plain .infinity.json gets the same
 * treatment here, minus the server-only bits (renditions, checking a page exists).
 *
 * A rich tooltip stays open while the pointer is over it, so its link can be clicked. It opens on
 * hover or focus of the info icon, a click on the icon pins it open, and Escape or a click
 * elsewhere closes it.
 */
import { util } from "./util";
import type { DialogNode } from "./types";

export interface RichTooltip {
    title?: string;
    description?: string;
    image?: string;
    imageSrc?: string;
    imageAlt?: string;
    ctaLabel?: string;
    ctaLink?: string;
    ctaHref?: string;
    ctaTarget?: string;
    placement?: string;
}

/** A field's help: plain text, a rich tooltip, or nothing. */
export type FieldHelp = string | RichTooltip | null;

const PLACEMENTS = ["left", "right", "top", "bottom"];
/** hovering the icon this long opens the card (focus and click open it at once) */
export const OPEN_DELAY = 500;
const CLOSE_DELAY = 250;
const RESTORE_DELAY = 200;

function str(node: DialogNode, ...names: string[]): string | undefined {
    for (const name of names) {
        const v = node[name];
        if (v !== undefined && v !== null && typeof v !== "object") {
            const s = String(v).trim();
            if (s) {
                return s;
            }
        }
    }
    return undefined;
}

/** "javascript:", "data:" and other schemes are dropped; paths, anchors, http(s) and mailto kept. */
export function safeUrl(url: string | undefined): string | undefined {
    if (!url) {
        return undefined;
    }
    const u = url.trim();
    if (/^(https?:|mailto:|tel:)/i.test(u) || /^[/#?.]/.test(u) || !/^[a-z][a-z0-9+.-]*:/i.test(u)) {
        return u;
    }
    return undefined;
}

/** "/content/site/page" -> "/content/site/page.html" (not DAM paths, not paths with an extension). */
export function pageHref(link: string | undefined): string | undefined {
    if (!link || !link.startsWith("/content/") || link.startsWith("/content/dam/")) {
        return link;
    }
    const m = /^([^?#]*)(.*)$/.exec(link)!;
    const last = m[1].substring(m[1].lastIndexOf("/") + 1);
    return last.indexOf(".") >= 0 ? link : m[1] + ".html" + m[2];
}

/**
 * The help of a field node: the fieldDescription child node when there is one, else the
 * fieldDescription property. Texts are translated with the Granite dictionary.
 */
export function fieldHelp(node: DialogNode): FieldHelp {
    const fd = node.fieldDescription;
    if (util.isNode(fd) && !fd["sling:resourceType"]) {
        const tip = normalize(fd);
        return tip.title || tip.description || tip.imageSrc || tip.ctaLabel ? tip : null;
    }
    const text = util.t(fd);
    return typeof text === "string" && text ? text : null;
}

/** A fieldDescription node as the resolver writes it, whichever way it was authored. */
export function normalize(fd: DialogNode): RichTooltip {
    const image = str(fd, "image", "fileReference");
    const link = str(fd, "ctaLink", "ctaHref");
    const placement = str(fd, "placement");
    return {
        title: util.t(str(fd, "title", "jcr:title")),
        description: util.t(str(fd, "description", "text", "jcr:description")),
        image,
        imageSrc: safeUrl(fd["twu:tooltip"] ? str(fd, "imageSrc") || image : image),
        imageAlt: util.t(str(fd, "imageAlt")),
        ctaLabel: util.t(str(fd, "ctaLabel", "ctaText")),
        ctaLink: link,
        ctaHref: safeUrl(fd["twu:tooltip"] ? str(fd, "ctaHref") || link : pageHref(link)),
        ctaTarget: str(fd, "ctaTarget"),
        placement: placement && PLACEMENTS.indexOf(placement) >= 0 ? placement : undefined
    };
}

/** Plain text of a field's help (search, data-fieldDescription, aria). */
export function helpText(help: FieldHelp): string {
    if (!help) {
        return "";
    }
    if (typeof help === "string") {
        return help;
    }
    return [help.title, help.description, help.ctaLabel].filter(Boolean).join(" - ");
}

/** The tooltip's inner markup: a card with title, text, image and link, in that order. */
export function richTooltipContent(tip: RichTooltip): string {
    let html = "<div class=\"twu-Tooltip-card\"><div class=\"twu-Tooltip-body\">";
    if (tip.title) {
        html += "<div class=\"twu-Tooltip-title\">" + util.esc(tip.title) + "</div>";
    }
    if (tip.description) {
        html += "<div class=\"twu-Tooltip-text\">" +
            util.esc(tip.description).replace(/\r?\n/g, "<br>") + "</div>";
    }
    if (tip.imageSrc) {
        html += "<div class=\"twu-Tooltip-media\"><img" + util.attrs({
            "class": "twu-Tooltip-image", src: tip.imageSrc, alt: tip.imageAlt || "", loading: "lazy"
        }) + "></div>";
    }
    if (tip.ctaLabel && tip.ctaHref) {
        const external = tip.ctaTarget === "_blank";
        html += "<a" + util.attrs({
            "class": "twu-Tooltip-cta", href: tip.ctaHref,
            target: tip.ctaTarget || undefined, rel: external ? "noopener noreferrer" : undefined
        }) + "><span>" + util.esc(tip.ctaLabel) + "</span><coral-icon" + util.attrs({
            icon: external ? "linkOut" : "chevronRight", size: "XS", alt: ""
        }) + "></coral-icon></a>";
    }
    return html + "</div></div>";
}

/** The info icon + tooltip for a field's help (Granite's markup, enriched for rich tooltips). */
export function fieldInfoHtml(descId: string, help: FieldHelp, placement?: string): string {
    if (!help) {
        return "";
    }
    // plain text gets the same card (and the same hover behaviour), with just the text in it
    const plain = typeof help === "string";
    const tip: RichTooltip = typeof help === "string" ? { description: help } : help;
    const icon = "<coral-icon" + util.attrs({
        "class": ["coral-Form-fieldinfo", "twu-Tooltip-trigger"],
        icon: "infoCircle", tabindex: "0",
        "aria-labelledby": descId, "aria-describedby": descId, alt: "description",
        "aria-expanded": "false"
    }) + "></coral-icon>";
    return icon + "<coral-tooltip" + util.attrs({
        "class": ["twu-Tooltip", plain ? "twu-Tooltip--plain" : undefined],
        target: "_prev", placement: tip.placement || placement || "left",
        id: descId, interaction: "off", variant: "default", role: "tooltip",
        // a 320px card rarely fits beside the icon inside the dialog's scroll area
        within: "viewport",
        "data-twu-tooltip": "true"
    }) + "><coral-tooltip-content>" + richTooltipContent(tip) + "</coral-tooltip-content></coral-tooltip>";
}

/* ------------------------------------------------------------------ behaviour */

interface TipState {
    pinned: boolean;
    timer?: number;
    openTimer?: number;
    restore?: number;
}

const states = new WeakMap<Element, TipState>();

function tooltipFor(trigger: Element): (HTMLElement & { open?: boolean }) | null {
    const id = trigger.getAttribute("aria-describedby");
    const tip = id ? document.getElementById(id) : null;
    return tip && tip.classList.contains("twu-Tooltip") ? tip as HTMLElement & { open?: boolean } : null;
}

function triggerFor(tip: Element): Element | null {
    if (!tip.id) {
        return null;
    }
    const triggers = document.querySelectorAll(".twu-Tooltip-trigger[aria-describedby]");
    for (let i = 0; i < triggers.length; i++) {
        if (triggers[i].getAttribute("aria-describedby") === tip.id) {
            return triggers[i];
        }
    }
    return null;
}

function state(tip: Element): TipState {
    let s = states.get(tip);
    if (!s) {
        s = { pinned: false };
        states.set(tip, s);
    }
    return s;
}

type Tip = HTMLElement & { open?: boolean; target?: unknown };

/**
 * An open card lives in <body>: inside the dialog, its scroll area and the panels around it
 * would clip it. It goes back next to its icon when it closes, so it leaves with the dialog.
 */
function setOpen(trigger: Element, tip: Tip, open: boolean): void {
    const s = state(tip);
    window.clearTimeout(s.timer);
    window.clearTimeout(s.openTimer);
    s.openTimer = undefined;
    window.clearTimeout(s.restore);
    if (!open) {
        s.pinned = false;
    }
    if (open && tip.parentElement !== document.body) {
        tip.target = trigger;
        document.body.appendChild(tip);
    }
    if (!!tip.open !== open) {
        tip.open = open;
    }
    if (!open && tip.parentElement === document.body) {
        // after Coral's fade-out
        s.restore = window.setTimeout(() => {
            if (tip.open) {
                return;
            }
            if (trigger.isConnected) {
                trigger.insertAdjacentElement("afterend", tip);
            } else {
                tip.remove();
            }
        }, RESTORE_DELAY);
    }
    trigger.setAttribute("aria-expanded", String(open));
}

function closeLater(trigger: Element, tip: HTMLElement & { open?: boolean }): void {
    const s = state(tip);
    if (s.pinned) {
        return;
    }
    window.clearTimeout(s.timer);
    s.timer = window.setTimeout(() => setOpen(trigger, tip, false), CLOSE_DELAY);
}

function closeAll(except?: Element): void {
    document.querySelectorAll<HTMLElement & { open?: boolean }>(".twu-Tooltip").forEach((tip) => {
        if (tip !== except && tip.open) {
            const trigger = triggerFor(tip);
            if (trigger) {
                setOpen(trigger, tip, false);
            } else {
                tip.open = false;
            }
        }
    });
}

/** A hovered/focused trigger or tooltip, with its partner. */
function pair(target: EventTarget | null): { trigger: Element; tip: HTMLElement & { open?: boolean } } | null {
    if (!(target instanceof Element)) {
        return null;
    }
    const trigger = target.closest(".twu-Tooltip-trigger");
    if (trigger) {
        const tip = tooltipFor(trigger);
        return tip ? { trigger, tip } : null;
    }
    const tip = target.closest(".twu-Tooltip") as (HTMLElement & { open?: boolean }) | null;
    const t = tip && triggerFor(tip);
    return tip && t ? { trigger: t, tip } : null;
}

let installed = false;

/** Document-level handlers for every rich tooltip (they move to body when Coral opens them). */
export function installTooltips(): void {
    if (installed || typeof document === "undefined") {
        return;
    }
    installed = true;

    const open = (p: { trigger: Element; tip: Tip }) => {
        closeAll(p.tip);
        setOpen(p.trigger, p.tip, true);
    };
    const enter = (e: Event) => {
        const p = pair(e.target);
        if (!p) {
            return;
        }
        const s = state(p.tip);
        if (p.tip.open) {
            // back on the icon or the card before it closed: keep it
            window.clearTimeout(s.timer);
            return;
        }
        if (e.type !== "mouseover") {
            open(p);
            return;
        }
        // hovering the icon opens the card after a short pause, so passing over it does nothing
        if (s.openTimer === undefined) {
            s.openTimer = window.setTimeout(() => {
                s.openTimer = undefined;
                open(p);
            }, OPEN_DELAY);
        }
    };
    const leave = (e: Event) => {
        const p = pair(e.target);
        const to = (e as MouseEvent | FocusEvent).relatedTarget;
        if (!p || (to instanceof Node && (p.tip.contains(to) || p.trigger.contains(to)))) {
            return;
        }
        const s = state(p.tip);
        if (s.openTimer !== undefined) {
            window.clearTimeout(s.openTimer);
            s.openTimer = undefined;
        }
        closeLater(p.trigger, p.tip);
    };

    installOptionTips();

    document.addEventListener("mouseover", enter);
    document.addEventListener("focusin", enter);
    document.addEventListener("mouseout", leave);
    document.addEventListener("focusout", leave);

    document.addEventListener("click", (e) => {
        const p = pair(e.target);
        if (p && (e.target as Element).closest(".twu-Tooltip-trigger")) {
            const s = state(p.tip);
            s.pinned = !s.pinned || !p.tip.open;
            setOpen(p.trigger, p.tip, s.pinned);
            return;
        }
        if (!p) {
            closeAll();
        }
    });

    document.addEventListener("keydown", (e) => {
        const p = pair(e.target);
        if (e.key === "Escape") {
            const open = document.querySelector(".twu-Tooltip[open]");
            if (open) {
                // close the tooltip, not the dialog
                e.stopPropagation();
                closeAll();
            }
        } else if (p && (e.key === "Enter" || e.key === " ") && (e.target as Element).closest(".twu-Tooltip-trigger")) {
            e.preventDefault();
            const s = state(p.tip);
            s.pinned = !p.tip.open;
            setOpen(p.trigger, p.tip, s.pinned);
        }
    }, true);
}

/* ------------------------------------------------------------------ option tooltips */

/*
 * The options of a select or autocomplete can have help too: a fieldDescription child node (or
 * property) on an item under items/. The cards are rendered once, hidden, next to the field
 * (optionHelpHtml), and the field points at them with data-twu-option-help. Hovering an option
 * in the open list for OPEN_DELAY (or moving to it with the keyboard) shows its card beside the
 * list, in one shared tooltip.
 */

export const OPTION_HELP_ATTR = "data-twu-option-help";
const OPTION_ITEMS = "coral-selectlist-item, .coral-SelectList-item--option";

/** Hidden cards for the items that have help; "" when none has. Give the field host[OPTION_HELP_ATTR] = id. */
export function optionHelpHtml(items: DialogNode[]): { id?: string; html: string } {
    const entries: string[] = [];
    items.forEach((item) => {
        const help = fieldHelp(item);
        if (!help) {
            return;
        }
        const tip: RichTooltip = typeof help === "string" ? { description: help } : help;
        entries.push("<div" + util.attrs({
            "data-value": item.value === undefined ? "" : String(item.value),
            "data-placement": tip.placement
        }) + ">" + richTooltipContent(tip) + "</div>");
    });
    if (!entries.length) {
        return { html: "" };
    }
    const id = "twu-options-" + util.uid();
    return { id, html: "<div" + util.attrs({ "class": "twu-OptionHelp", id, hidden: true }) + ">" + entries.join("") + "</div>" };
}

/** Values of the items that have help (to mark them in the list). */
function helpValues(host: Element): Element[] {
    const source = document.getElementById(host.getAttribute(OPTION_HELP_ATTR) || "");
    return source ? Array.prototype.slice.call(source.children) : [];
}

function hostOf(el: Element): Element | null {
    const host = el.closest("[" + OPTION_HELP_ATTR + "]");
    if (host) {
        return host;
    }
    // a list Coral moved out of its field still knows what it belongs to
    const overlay = el.closest("coral-popover, coral-overlay") as (Element & { target?: unknown }) | null;
    const target = overlay && overlay.target;
    return target instanceof Element ? target.closest("[" + OPTION_HELP_ATTR + "]") : null;
}

function optionValue(item: Element): string {
    return item.tagName === "CORAL-SELECTLIST-ITEM" ?
        String((item as Element & { value?: string }).value ?? item.getAttribute("value") ?? "") :
        item.getAttribute("data-value") || "";
}

/** The option under the pointer and its card source, when it has help. */
export function optionHelpFor(target: EventTarget | null): { item: Element; entry: Element } | null {
    if (!(target instanceof Element)) {
        return null;
    }
    const item = target.closest(OPTION_ITEMS);
    const host = item && hostOf(item);
    if (!item || !host) {
        return null;
    }
    const value = optionValue(item);
    const entry = helpValues(host).filter((e) => e.getAttribute("data-value") === value)[0];
    return entry ? { item, entry } : null;
}

/** Mark the options that have help (an info icon after the label). */
function markOptions(host: Element, root: ParentNode): void {
    const values = helpValues(host).map((e) => e.getAttribute("data-value"));
    root.querySelectorAll(OPTION_ITEMS).forEach((item) => {
        item.classList.toggle("twu-Option--help", values.indexOf(optionValue(item)) >= 0);
    });
}

/** The lists of a field: inside it, or popovers elsewhere that target something inside it. */
function markOpenLists(host: Element): void {
    markOptions(host, host);
    document.querySelectorAll("coral-popover, coral-overlay").forEach((overlay) => {
        const target = (overlay as Element & { target?: unknown }).target;
        if (target instanceof Element && host.contains(target)) {
            markOptions(host, overlay);
        }
    });
}

let optionTip: Tip | null = null;
let optionItem: Element | null = null;
let pendingItem: Element | null = null;
let optionOpenTimer: number | undefined;
let optionCloseTimer: number | undefined;

function sharedOptionTip(): Tip {
    if (!optionTip || !optionTip.isConnected) {
        // createElement, so Coral upgrades it straight away (parsed markup is not always upgraded)
        const tip = document.createElement("coral-tooltip") as Tip;
        const attrs: Record<string, string> = {
            placement: "right", within: "viewport", interaction: "off", variant: "default", role: "tooltip"
        };
        Object.keys(attrs).forEach((k) => tip.setAttribute(k, attrs[k]));
        tip.classList.add("twu-Tooltip", "twu-OptionTip");
        document.body.appendChild(tip);
        optionTip = tip;
    }
    return optionTip;
}

function showOption(item: Element, entry: Element): void {
    window.clearTimeout(optionOpenTimer);
    window.clearTimeout(optionCloseTimer);
    pendingItem = null;
    const tip = sharedOptionTip();
    if (optionItem !== item || !tip.open) {
        tip.open = false;
        tip.setAttribute("placement", entry.getAttribute("data-placement") || "right");
        tip.target = item;
        optionItem = item;
    }
    // Coral renders its own content element, so fill whichever it has now
    let content = (tip as Tip & { content?: HTMLElement }).content || tip.querySelector("coral-tooltip-content");
    if (!content) {
        content = tip.appendChild(document.createElement("coral-tooltip-content"));
    }
    if (content.getAttribute("data-twu-for") !== entry.parentElement!.id + "|" + entry.getAttribute("data-value")) {
        content.innerHTML = entry.innerHTML;
        content.setAttribute("data-twu-for", entry.parentElement!.id + "|" + entry.getAttribute("data-value"));
    }
    tip.open = true;
}

export function hideOptionTip(): void {
    window.clearTimeout(optionOpenTimer);
    window.clearTimeout(optionCloseTimer);
    pendingItem = null;
    optionItem = null;
    if (optionTip && optionTip.open) {
        optionTip.open = false;
    }
}

let optionsInstalled = false;

function installOptionTips(): void {
    if (optionsInstalled) {
        return;
    }
    optionsInstalled = true;

    document.addEventListener("mouseover", (e) => {
        const target = e.target as Element;
        if (optionTip && optionTip.contains(target)) {
            window.clearTimeout(optionCloseTimer);
            return;
        }
        const o = optionHelpFor(target);
        if (!o) {
            return;
        }
        if (!o.item.classList.contains("twu-Option--help")) {
            const list = o.item.parentElement;
            const host = hostOf(o.item);
            if (list && host) {
                markOptions(host, list);
            }
        }
        window.clearTimeout(optionCloseTimer);
        if (optionTip && optionTip.open) {
            // a card is showing: follow the pointer from option to option at once
            showOption(o.item, o.entry);
        } else if (pendingItem !== o.item) {
            window.clearTimeout(optionOpenTimer);
            pendingItem = o.item;
            optionOpenTimer = window.setTimeout(() => showOption(o.item, o.entry), OPEN_DELAY);
        }
    });

    document.addEventListener("mouseout", (e) => {
        const from = e.target as Element;
        const to = e.relatedTarget;
        const fromOption = from instanceof Element && from.closest(OPTION_ITEMS);
        const fromTip = optionTip && optionTip.contains(from);
        if (!fromOption && !fromTip) {
            return;
        }
        if (to instanceof Node && ((optionTip && optionTip.contains(to)) || (fromOption && fromOption.contains(to)))) {
            return;
        }
        if (fromOption && pendingItem === fromOption) {
            window.clearTimeout(optionOpenTimer);
            pendingItem = null;
        }
        window.clearTimeout(optionCloseTimer);
        optionCloseTimer = window.setTimeout(hideOptionTip, CLOSE_DELAY);
    });

    // arrow keys move focus through a Coral select's list
    document.addEventListener("focusin", (e) => {
        const o = optionHelpFor(e.target);
        if (o) {
            showOption(o.item, o.entry);
        } else if (optionTip && optionTip.open && e.target instanceof Element && e.target.closest(OPTION_ITEMS)) {
            hideOptionTip();
        }
    });

    // mark options with help when a select opens its list (the list may be moved to <body>)
    document.addEventListener("coral-select:showitems", (e) => {
        const host = e.target instanceof Element && e.target.closest("[" + OPTION_HELP_ATTR + "]");
        if (host) {
            window.setTimeout(() => markOpenLists(host), 0);
        }
    });
    // drop the card when its list closes
    document.addEventListener("coral-overlay:close", (e) => {
        if (e.target !== optionTip && optionItem && (e.target as Element).contains(optionItem)) {
            hideOptionTip();
        }
    });
}
