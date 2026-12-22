/*
 * Header layout
 *
 * Cancel and Done size to their text, and AEM moves them between places. In a floating dialog
 * they are in <coral-dialog-footer>, which the cards theme lifts into the header bar. In
 * fullscreen they sit inside the header's own action group. So the space they take on the right
 * of the header is not fixed. This measures it and publishes it to the stylesheet as:
 *
 *   --twu-footer-space   width of the lifted footer buttons plus their gap (0 when empty)
 *   --twu-actions-space  everything on the right of the header (icons, Cancel, Done) plus a gap
 *
 * The theme uses them to place the icon group, size and centre the search box, and stop the
 * title before it reaches them.
 */
import { onDialogForms } from "../core/coral";

const GAP = 12;

function measure(form: HTMLFormElement): void {
    const header = form.querySelector("._coral-Dialog-header") || form.querySelector("coral-dialog-header");
    const actions = form.querySelector("coral-dialog-header .cq-dialog-actions");
    const footer = form.querySelector(":scope > coral-dialog-footer");
    if (!header) {
        return;
    }
    let footerWidth = 0;
    if (footer && footer.querySelector("button")) {
        footerWidth = footer.getBoundingClientRect().width;
    }
    form.style.setProperty("--twu-footer-space", (footerWidth ? Math.ceil(footerWidth) + GAP : 0) + "px");

    // after the footer space is set the icons move; measure their left edge on the next frame
    requestAnimationFrame(() => {
        const right = header.getBoundingClientRect().right;
        let left = right;
        [actions, footerWidth ? footer : null].forEach((el) => {
            if (el && el.getBoundingClientRect().width) {
                left = Math.min(left, el.getBoundingClientRect().left);
            }
        });
        form.style.setProperty("--twu-actions-space", Math.ceil(right - left) + GAP + "px");
    });
}

export function attachHeaderLayout(form: HTMLFormElement): void {
    if (!form || form.hasAttribute("data-twu-header") || typeof ResizeObserver === "undefined") {
        return;
    }
    form.setAttribute("data-twu-header", "");
    const update = () => measure(form);
    const observer = new ResizeObserver(update);
    ["coral-dialog-header .cq-dialog-actions", ":scope > coral-dialog-footer"].forEach((selector) => {
        const el = form.querySelector(selector);
        if (el) {
            observer.observe(el);
        }
    });
    // buttons move between footer and header when fullscreen is toggled
    new MutationObserver(update).observe(form.closest("coral-dialog") || form, {
        attributes: true,
        attributeFilter: ["class"]
    });
    update();
}

export function installHeaderLayout(): void {
    onDialogForms("data-twu-header", attachHeaderLayout);
}
