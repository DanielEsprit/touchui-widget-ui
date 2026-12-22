/*
 * cq/gui/components/authoring/dialog/richtext - Rich Text Editor.
 * The RTE reads its plugin/toolbar config from <node>.config.json<content> on the server.
 */
import { register, config } from "../core/namespace";
import { util } from "../core/util";
import { fieldHelp, helpText } from "../core/tooltip";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("cq/gui/components/authoring/dialog/richtext", function richtext(node: DialogNode, ctx: Context) {
    let f = ctx.field(node);
    let value = util.first(ctx.value(node)) || "";
    let shared = {
        "data-useFixedInlineToolbar": node.useFixedInlineToolbar !== undefined ? String(util.bool(node.useFixedInlineToolbar)) : undefined,
        "data-fieldLabel": util.t(node.fieldLabel),
        "data-fieldDescription": helpText(fieldHelp(node)) || undefined,
        name: node.name,
        value: value
    };
    let configPath = util.toRepoPath(node.__path) + ".config.json" + util.toRepoPath(ctx.root.contentPath);
    let html = "<div" + util.attrs(ctx.commonAttrs(node, {
        "class": ["cq-RichText", "richtext-container", "coral-Form-field", "coral-DecoratedTextfield"]
    })) + ">" +
        "<input" + util.attrs(Object.assign({ type: "hidden", "data-cq-richtext-input": "true" }, shared)) + ">" +
        "<input type=\"hidden\" name=\"./textIsRich\" value=\"true\">" +
        "<div" + util.attrs(Object.assign({
            "data-cq-richtext-editable": "true",
            "class": "cq-RichText-editable coral-RichText-editable coral-RichText coral-DecoratedTextfield-input",
            "data-config-path": configPath,
            "data-use-fixed-inline-toolbar": util.bool(node.useFixedInlineToolbar) ? "true" : "false",
            "data-custom-start": node.customStart || "null",
            "data-editor-type": node.editorType || "text",
            "data-external-style-sheets": node.externalStyleSheets ? [].concat(node.externalStyleSheets).join(",") : ""
        }, shared)) + "></div></div>";
    return f.wrap(html);
});
