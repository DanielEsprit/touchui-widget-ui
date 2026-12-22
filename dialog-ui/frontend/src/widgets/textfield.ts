/*
 * granite/ui/components/coral/foundation/form/textfield - single-line text input.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/textfield", function textfield(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let emptyText = util.t(node.emptyText);
    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        type: "text",
        name: node.name,
        placeholder: emptyText,
        "aria-label": emptyText,
        labelledby: f.labelledby,
        value: util.first(ctx.value(node)) || "",
        maxlength: node.maxlength,
        autocomplete: node.autocomplete,
        autofocus: util.bool(node.autofocus),
        disabled: util.bool(node.disabled),
        readOnly: util.bool(node.readOnly),
        "aria-required": f.required ? "true" : undefined
    }, ctx.validationAttrs(node), { is: "coral-textfield" }));
    return f.wrap("<input" + util.attrs(attrs) + ">");
});
