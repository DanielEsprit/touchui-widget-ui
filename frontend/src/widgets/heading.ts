/*
 * granite/ui/components/coral/foundation/heading - h1..h6 heading text.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/heading", function heading(node: DialogNode, ctx: Context) {
    let level = Math.min(6, Math.max(1, parseInt(node.level, 10) || 1));
    return "<h" + level + util.attrs(ctx.commonAttrs(node, { "class": ["coral-Heading", "coral-Heading--" + level] })) + ">" +
        util.esc(util.t(node.text || "")) + "</h" + level + ">";
});
