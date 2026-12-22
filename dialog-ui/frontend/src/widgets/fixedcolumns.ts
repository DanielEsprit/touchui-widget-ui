/*
 * granite/ui/components/coral/foundation/fixedcolumns - side-by-side columns.
 * Each child becomes a .coral-FixedColumn-column holding that child's items.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { isRendered, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/fixedcolumns", async function fixedcolumns(node: DialogNode, ctx: Context) {
    let attrs = ctx.commonAttrs(node, {
        "class": ["coral-FixedColumn", util.bool(node.margin) ? "foundation-layout-util-vmargin" : null]
    });
    let columns = await Promise.all(util.children(node.items).map(async function (col) {
        if (!isRendered(col, ctx)) {
            return "";
        }
        let inner = util.isNode(col.items) ? await ctx.renderChildren(col) : await ctx.render(col);
        return "<div" + util.attrs(ctx.commonAttrs(col, { "class": ["coral-FixedColumn-column"] })) + ">" + inner + "</div>";
    }));
    return "<div" + util.attrs(attrs) + ">" + columns.join("") + "</div>";
});
