/*
 * granite/ui/components/coral/foundation/form/hidden - hidden input (also used for @TypeHint etc.).
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/hidden", function hidden(node: DialogNode, ctx: Context) {
    let value = util.first(ctx.value(node));
    let attrs = ctx.commonAttrs(node, {
        type: "hidden",
        name: node.name,
        value: value === undefined ? "" : value,
        disabled: util.bool(node.disabled)
    });
    return "<input" + util.attrs(attrs) + ">";
});
