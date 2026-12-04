/*
 * granite/ui/components/coral/foundation/tabs - Coral tab view; each child is a panel
 * titled by its jcr:title. Supports maximized, orientation, size and parentConfig/active|icon.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { isRendered, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/tabs", async function tabs(node: DialogNode, ctx: Context) {
    let maximized = util.bool(node.maximized);
    let panels = util.children(node.items).filter(function (p) { return isRendered(p, ctx); });

    let tablist = "<coral-tablist" + util.attrs({ size: node.size, "aria-label": util.t("Side panel options") }) + ">";
    let stack = "<coral-panelstack" + util.attrs({ maximized: maximized }) + ">";
    for (let i = 0; i < panels.length; i++) {
        let panel = panels[i];
        let cfg = panel.parentConfig || {};
        tablist += "<coral-tab" + util.attrs({
            icon: cfg.icon,
            selected: util.bool(cfg.active)
        }) + ">" + util.esc(util.t(panel["jcr:title"] || "")) + "</coral-tab>";
        stack += "<coral-panel>" + await ctx.render(panel) + "</coral-panel>";
    }
    tablist += "</coral-tablist>";
    stack += "</coral-panelstack>";

    let attrs = ctx.commonAttrs(node, { maximized: maximized, orientation: node.orientation });
    return "<coral-tabview" + util.attrs(attrs) + ">" + tablist + stack + "</coral-tabview>";
});
