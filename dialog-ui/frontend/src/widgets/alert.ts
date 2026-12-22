/*
 * granite/ui/components/coral/foundation/alert - info/success/warning/error message box.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/alert", function alert(node: DialogNode, ctx: Context) {
    let attrs = ctx.commonAttrs(node, { variant: node.variant || "info", size: node.size });
    let title = util.t(node["jcr:title"]);
    return "<coral-alert" + util.attrs(attrs) + ">" +
        (title ? "<coral-alert-header>" + util.esc(title) + "</coral-alert-header>" : "") +
        "<coral-alert-content>" + util.esc(util.t(node.text || "")) + "</coral-alert-content></coral-alert>";
});
