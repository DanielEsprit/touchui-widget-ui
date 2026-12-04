/*
 * granite/ui/components/coral/foundation/container - generic grouping element.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/container", async function container(node: DialogNode, ctx: Context) {
    let attrs = ctx.commonAttrs(node, {
        "class": util.bool(node.margin) ? ["foundation-layout-util-vmargin"] : []
    });
    return "<div" + util.attrs(attrs) + ">" + await ctx.renderChildren(node) + "</div>";
});
