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
    const rich = typeof help !== "string";
    const icon = "<coral-icon" + util.attrs({
        "class": ["coral-Form-fieldinfo", rich ? "twu-Tooltip-trigger" : undefined],
        icon: "infoCircle", tabindex: "0",
        "aria-labelledby": descId, "aria-describedby": descId, alt: "description",
        "aria-expanded": rich ? "false" : undefined
    }) + "></coral-icon>";
    if (!rich) {
        return icon + "<coral-tooltip" + util.attrs({ target: "_prev", placement: placement || "left", id: descId }) +
            "><coral-tooltip-content>" + util.esc(help) + "</coral-tooltip-content></coral-tooltip>";
    }
    return icon + "<coral-tooltip" + util.attrs({
        "class": "twu-Tooltip", target: "_prev", placement: help.placement || placement || "left",
        id: descId, interaction: "off", variant: "default", role: "tooltip",
        // a 320px card rarely fits beside the icon inside the dialog's scroll area
        within: "viewport",
        "data-twu-tooltip": "true"
    }) + "><coral-tooltip-content>" + richTooltipContent(help) + "</coral-tooltip-content></coral-tooltip>";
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
