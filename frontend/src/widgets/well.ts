/*
 * granite/ui/components/coral/foundation/well - shaded grouping box.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/well", async function well(node: DialogNode, ctx: Context) {
    return "<div" + util.attrs(ctx.commonAttrs(node, { "class": ["coral-Well"] })) + ">" +
        await ctx.renderChildren(node) + "</div>";
});
