/*
 * granite/ui/components/coral/foundation/text - plain read-only text.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/text", function text(node: DialogNode, ctx: Context) {
    return "<span" + util.attrs(ctx.commonAttrs(node)) + ">" + util.esc(util.t(node.text || "")) + "</span>";
});
