/*
 * cq/gui/components/authoring/dialog/sizefield - paired width/height number inputs.
 * Width and height come from the child nodes "width" and "height".
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { fieldHelp, helpText } from "../core/tooltip";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("cq/gui/components/authoring/dialog/sizefield", function sizefield(node: DialogNode, ctx: Context) {
    function part(child: unknown, cls: string) {
        if (!util.isNode(child)) {
            return "";
        }
        let value = util.first(ctx.value(child));
        return "<coral-numberinput" + util.attrs(Object.assign({
            "class": cls,
            name: child.name,
            value: value === undefined ? "" : value,
            placeholder: util.t(child.emptyText)
        }, ctx.validationAttrs(child))) + "></coral-numberinput>";
    }
    let label = util.t(node.fieldLabel);
    let html = "<div" + util.attrs(ctx.commonAttrs(node, {
        "class": ["coral-Form-field", "cq-Sizefield", "coral-Form-field"],
        "data-fieldDescription": helpText(fieldHelp(node)) || undefined
    })) + ">" + part(node.width, "cq-Sizefield-width") + part(node.height, "cq-Sizefield-height") + "</div>";
    return "<div class=\"coral-Form-fieldwrapper\">" +
        (label ? "<label class=\"coral-Form-fieldlabel\">" + util.esc(label) + "</label>" : "") + html + "</div>";
});
