/*
 * granite/ui/components/coral/foundation/accordion - collapsible panels.
 * Supports variant, multiple and parentConfig/active on each panel.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { isRendered, renderHiddenAttrs, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/accordion", async function accordion(node: DialogNode, ctx: Context) {
    let items = await Promise.all(util.children(node.items).map(async function (panel) {
        if (!isRendered(panel, ctx)) {
            return "";
        }
        let cfg = panel.parentConfig || {};
        return "<coral-accordion-item" + util.attrs(Object.assign({ selected: util.bool(cfg.active), disabled: util.bool(cfg.disabled) }, renderHiddenAttrs(panel))) + ">" +
            "<coral-accordion-item-label>" + util.esc(util.t(panel["jcr:title"] || "")) + "</coral-accordion-item-label>" +
            "<coral-accordion-item-content>" + await ctx.render(panel) + "</coral-accordion-item-content>" +
            "</coral-accordion-item>";
    }));
    let attrs = ctx.commonAttrs(node, { multiple: util.bool(node.multiple), variant: node.variant || "default" });
    return "<coral-accordion" + util.attrs(attrs) + ">" + items.join("") + "</coral-accordion>";
});
