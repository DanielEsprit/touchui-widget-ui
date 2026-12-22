/*
 * granite/ui/components/coral/foundation/tabs - Coral tab view; each child is a panel
 * titled by its jcr:title. Supports maximized, orientation, size and parentConfig/active|icon.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { isRendered, renderHiddenAttrs, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/tabs", async function tabs(node: DialogNode, ctx: Context) {
    let maximized = util.bool(node.maximized);
    let panels = util.children(node.items).filter(function (p) { return isRendered(p, ctx); });

    let tablist = "<coral-tablist" + util.attrs({ size: node.size, "aria-label": util.t("Side panel options") }) + ">";
    let stack = "<coral-panelstack" + util.attrs({ maximized: maximized }) + ">";
    // Coral selects the first tab when none is active: make that the first visible one
    let visible = panels.filter(function (p) { return !renderHiddenAttrs(p).hidden; });
    let hasActive = visible.some(function (p) { return util.bool((p.parentConfig || {}).active); });
    for (let i = 0; i < panels.length; i++) {
        let panel = panels[i];
        let cfg = Object.assign({}, panel.parentConfig || {});
        if (!hasActive && panel === visible[0]) {
            cfg.active = true;
        }
        tablist += "<coral-tab" + util.attrs(Object.assign({
            icon: cfg.icon,
            selected: util.bool(cfg.active) && !renderHiddenAttrs(panel).hidden
        }, renderHiddenAttrs(panel))) + ">" + util.esc(util.t(panel["jcr:title"] || "")) + "</coral-tab>";
        stack += "<coral-panel" + util.attrs(renderHiddenAttrs(panel)) + ">" + await ctx.render(panel) + "</coral-panel>";
    }
    tablist += "</coral-tablist>";
    stack += "</coral-panelstack>";

    let attrs = ctx.commonAttrs(node, { maximized: maximized, orientation: node.orientation });
    return "<coral-tabview" + util.attrs(attrs) + ">" + tablist + stack + "</coral-tabview>";
});
