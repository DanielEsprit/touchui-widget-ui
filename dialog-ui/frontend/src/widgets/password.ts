/*
 * granite/ui/components/coral/foundation/form/password - masked text input.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/password", function password(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let emptyText = util.t(node.emptyText);
    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": [f.fieldClass],
        type: "password",
        name: node.name,
        autocomplete: "off",
        placeholder: emptyText,
        "aria-label": emptyText,
        labelledby: f.labelledby,
        value: util.first(ctx.value(node)) || "",
        disabled: util.bool(node.disabled),
        "aria-required": f.required ? "true" : undefined
    }, ctx.validationAttrs(node), { is: "coral-textfield" }));
    return f.wrap("<input" + util.attrs(attrs) + ">");
});
