/*
 * granite/ui/components/coral/foundation/form/userpicker - user/group autocomplete.
 * Suggestions come from the dialog node's .userlist.html selector on the server.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/userpicker", function userpicker(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let src = util.toRepoPath(node.__path).replace(/:/g, "%3a") +
        ".userlist.html?_charset_=utf-8{&query,start,end}" +
        (util.bool(node.impersonatesOnly) ? "&impersonatesOnly=true" : "") +
        (util.bool(node.hideServiceUsers) ? "&hideServiceUsers=true" : "") +
        (node.groupsOnly !== undefined && util.bool(node.groupsOnly) ? "&groupsOnly=true" : "") +
        (node.usersOnly !== undefined && util.bool(node.usersOnly) ? "&usersOnly=true" : "");
    let input = "<input" + util.attrs({
        "class": "coral-InputGroup-input js-coral-Autocomplete-textfield",
        type: "text",
        name: node.name,
        value: util.first(ctx.value(node)),
        placeholder: util.t(node.emptyText),
        is: "coral-textfield",
        "aria-labelledby": f.labelledby,
        disabled: util.bool(node.disabled)
    }) + ">";
    let attrs = ctx.commonAttrs(node, Object.assign({
        "class": ["coral-Form-field", "granite-autocomplete", "coral-Autocomplete"],
        "data-forceselection": "true"
    }, ctx.validationAttrs(node)));
    return f.wrap("<div" + util.attrs(attrs) + ">" +
        "<div class=\"coral-InputGroup coral-InputGroup--block js-coral-Autocomplete-inputGroup\" role=\"combobox\">" + input +
        "<span class=\"coral-InputGroup-button\"><button class=\"js-coral-Autocomplete-toggleButton\" type=\"button\" title=\"" +
        util.esc(util.t("Toggle")) + "\" is=\"coral-button\" icon=\"chevronDown\" iconSize=\"XS\"></button></span></div>" +
        "<ul" + util.attrs({
            "class": "coral-SelectList js-coral-Autocomplete-selectList",
            "data-type": "dynamic",
            "data-granite-autocomplete-src": src,
            "data-datapagesize": "25"
        }) + "></ul></div>");
});
