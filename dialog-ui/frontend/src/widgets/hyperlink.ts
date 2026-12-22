/*
 * granite/ui/components/coral/foundation/hyperlink - anchor link.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/hyperlink", function hyperlink(node: DialogNode, ctx: Context) {
    let attrs = ctx.commonAttrs(node, {
        target: node.target,
        href: node.href,
        rel: node.rel,
        "class": [node.variant ? null : "coral-Link"],
        is: node.variant ? "coral-anchorbutton" : undefined,
        variant: node.variant,
        icon: node.icon
    });
    let label = util.t(node.text || "");
    if (node.icon && util.bool(node.hideText)) {
        attrs["aria-label"] = label;
        label = "";
    }
    return "<a" + util.attrs(attrs) + ">" + util.esc(label) + "</a>";
});
