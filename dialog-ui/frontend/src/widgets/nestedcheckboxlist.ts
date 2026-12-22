/*
 * granite/ui/components/coral/foundation/form/nestedcheckboxlist - checkbox tree.
 * Each item is a checkbox; an item's "sublist" child is another nestedcheckboxlist.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { isRendered, renderHiddenAttrs, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/nestedcheckboxlist", async function nestedcheckboxlist(node: DialogNode, ctx: Context) {
    let items = await Promise.all(util.children(node.items).map(async function (item) {
        if (!isRendered(item, ctx)) {
            return "";
        }
        let sub = util.isNode(item.sublist) ? await ctx.render(item.sublist) : "";
        return "<li" + util.attrs({
            "class": ["foundation-nestedcheckboxlist-item", renderHiddenAttrs(item)["class"]],
            hidden: renderHiddenAttrs(item).hidden,
            role: sub ? "group" : undefined
        }) + ">" +
            await ctx.render(item) + sub + "</li>";
    }));
    let attrs = ctx.commonAttrs(node, {
        "class": ["foundation-nestedcheckboxlist"],
        "data-foundation-nestedcheckboxlist-disconnected": String(util.bool(node.disconnected))
    });
    let html = "<ul" + util.attrs(attrs) + ">" + items.join("") + "</ul>";
    return node.fieldLabel ? ctx.field(node).wrap(html) : html;
});
