/*
 * granite/ui/components/coral/foundation/form/pathbrowser - legacy (deprecated) path browser.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("granite/ui/components/coral/foundation/form/pathbrowser", function pathbrowser(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let root = node.rootPath || "/";
    let predicate = node.predicate || "hierarchyNotFile";
    let attrs = ctx.commonAttrs(node, {
        "class": ["coral-Form-field", "coral-PathBrowser"],
        "data-init": "pathbrowser",
        "data-root-path": root,
        "data-option-loader": node.optionLoader || ("granite.ui.pathBrowser.pages." + predicate),
        "data-picker-src": node.pickerSrc || ("/libs/wcm/core/content/common/pathbrowser/column.html" + root + "?predicate=" + predicate),
        "data-crumb-root": node.crumbRoot || root.split("/").filter(Boolean)[0] || "",
        "data-picker-multiselect": String(util.bool(node.pickerMultiselect)),
        "data-root-path-valid-selection": String(util.bool(node.rootPathValidSelection, true))
    });
    let input = "<input" + util.attrs(Object.assign({
        "class": "coral-InputGroup-input js-coral-pathbrowser-input",
        type: "text",
        name: node.name,
        autocomplete: "off",
        is: "coral-textfield",
        placeholder: util.t(node.emptyText),
        "aria-labelledby": f.labelledby,
        value: util.first(ctx.value(node)) || "",
        disabled: util.bool(node.disabled)
    }, ctx.validationAttrs(node))) + ">";
    return f.wrap("<span" + util.attrs(attrs) + "><span class=\"coral-InputGroup coral-InputGroup--block\">" + input +
        "<span class=\"coral-InputGroup-button\"><button class=\"js-coral-pathbrowser-button\" type=\"button\" title=\"" +
        util.esc(util.t("Browse")) + "\" is=\"coral-button\" icon=\"folderSearch\" iconsize=\"S\"></button></span></span></span>");
});
