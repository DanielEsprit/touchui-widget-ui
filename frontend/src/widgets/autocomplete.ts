/*
 * granite/ui/components/coral/foundation/form/autocomplete - type-ahead over items/*,
 * single value or multiple (tag list). Datasource-driven ones are server-rendered.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import { hiddenHint, type Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/autocomplete", function autocomplete(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let multiple = util.bool(node.multiple);
    let values = util.toArray(ctx.value(node));
    let items = util.children(node.items);
    let labelFor = function (v: string) {
        let match = items.filter(function (i) { return String(i.value) === v; })[0];
        return match ? util.t(match.text) : v;
    };

    let input = "<input" + util.attrs({
        type: "text",
        placeholder: util.t(node.emptyText),
        name: multiple ? undefined : node.name,
        value: multiple ? undefined : (values[0] || ""),
        "class": "js-coral-Autocomplete-textfield coral-InputGroup-input",
        is: "coral-textfield",
        "aria-labelledby": f.labelledby,
        disabled: util.bool(node.disabled)
    }) + "/>";
    let html = (node.name && util.bool(node.deleteHint, true) ? hiddenHint(node.name, "@Delete") : "") +
        "<div class=\"coral-InputGroup coral-InputGroup--block js-coral-Autocomplete-inputGroup\" role=\"combobox\">" + input +
        "<span class=\"coral-InputGroup-button\"><button class=\"js-coral-Autocomplete-toggleButton\" type=\"button\" title=\"" +
        util.esc(util.t("Toggle")) + "\" is=\"coral-button\" icon=\"chevronDown\" iconSize=\"XS\"></button></span></div>";

    if (multiple) {
        html += "<ul" + util.attrs({ "class": "js-coral-Autocomplete-tagList coral-TagList", "data-fieldname": node.name }) + ">" +
            values.map(function (v) {
                return "<li class=\"coral-TagList-tag coral-TagList-tag--multiline\">" +
                    "<button class=\"coral-TagList-tag-removeButton coral-MinimalButton\" title=\"" + util.esc(util.t("Remove")) + "\">" +
                    "<i class=\"coral-Icon coral-Icon--sizeXS coral-Icon--close\"></i></button>" +
                    "<span class=\"coral-TagList-tag-label\">" + util.esc(labelFor(v)) + "</span>" +
                    "<input" + util.attrs({ type: "hidden", name: node.name, value: v }) + "></li>";
            }).join("") + "</ul>";
    }
    html += "<ul class=\"js-coral-Autocomplete-selectList coral-SelectList\">" + items.map(function (item) {
        return "<li" + util.attrs({
            "class": "coral-SelectList-item coral-SelectList-item--option",
            "data-value": item.value
        }) + ">" + util.esc(util.t(item.text || "")) + "</li>";
    }).join("") + "</ul>";

    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": ["coral-Form-field", "granite-autocomplete", "coral-Autocomplete"],
        "data-multiple": multiple ? "true" : undefined,
        "data-forceselection": util.bool(node.forceSelection) ? "true" : undefined
    }, ctx.validationAttrs(node)));
    return f.wrap("<div" + util.attrs(attrs) + ">" + html + "</div>");
});
