/*
 * granite/ui/components/coral/foundation/form/textarea - multi-line text input.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

const RESIZE: Record<string, string> = { vertical: "y", horizontal: "x", both: "both", none: "none" };

register("granite/ui/components/coral/foundation/form/textarea", function textarea(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let emptyText = util.t(node.emptyText);
    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass, "foundation-layout-util-resizable-" + (RESIZE[node.resize] || "none")],
        name: node.name,
        rows: node.rows || 5,
        cols: node.cols,
        placeholder: emptyText,
        "aria-label": emptyText,
        labelledby: f.labelledby,
        maxlength: node.maxlength,
        disabled: util.bool(node.disabled),
        readOnly: util.bool(node.readOnly),
        "aria-required": f.required ? "true" : undefined
    }, ctx.validationAttrs(node), { is: "coral-textarea" }));
    return f.wrap("<textarea" + util.attrs(attrs) + ">" + util.esc(util.first(ctx.value(node)) || "") + "</textarea>");
});
