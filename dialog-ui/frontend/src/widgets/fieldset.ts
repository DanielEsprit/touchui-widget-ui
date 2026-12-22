/*
 * granite/ui/components/coral/foundation/form/fieldset - titled group of fields.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/fieldset", async function fieldset(node: DialogNode, ctx: Context) {
    let title = util.t(node["jcr:title"]);
    let legend = title ? "<h2" + util.attrs({ id: "heading_" + util.uid(), "class": "coral-Form-fieldset-legend" }) + ">" +
        util.esc(title) + "</h2>" : "";
    return "<section" + util.attrs(ctx.commonAttrs(node, { "class": ["coral-Form-fieldset"] })) + ">" +
        legend + await ctx.renderChildren(node) + "</section>";
});
