/*
 * cq/gui/components/authoring/dialog - the dialog document itself.
 * Produces the same <coral-dialog><form class="cq-dialog"> shell the server renders,
 * so Granite.author.DialogFrame can handle it unchanged.
 */
import { register, config } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import { clientlibs } from "../core/clientlibs";
import type { DialogNode } from "../core/types";

register("cq/gui/components/authoring/dialog", async function dialog(node: DialogNode, ctx: Context) {
    let contentPath = ctx.contentPath;
    let title = util.t(node["jcr:title"]) || "";
    let head = await clientlibs.tags(node.extraClientlibs);
    let theme = config.theme && config.theme !== "none" ? config.theme : "";
    let dialogClass = "cq-Dialog twu-Dialog" + (theme ? " twu-theme-" + theme : "") +
        (theme && config.navTabs ? " twu-Dialog--navTabs" : "");

    let header = "<coral-dialog-header class=\"cq-dialog-header\"><div class=\"cq-dialog-actions u-coral-pullRight\">";
    if (node.helpPath) {
        header += "<button is=\"coral-button\" icon=\"helpCircle\" variant=\"minimal\" type=\"button\"" +
            " class=\"cq-dialog-header-action cq-dialog-help\"" + util.attrs({ "data-href": node.helpPath }) +
            " title=\"" + util.esc(util.t("Help")) + "\" aria-label=\"" + util.esc(util.t("Help")) + "\"></button>";
    }
    header += "<button is=\"coral-button\" type=\"button\" icon=\"close\" variant=\"minimal\"" +
        " class=\"cq-dialog-header-action cq-dialog-cancel\" title=\"" + util.esc(util.t("Cancel")) + "\"></button>" +
        "<button is=\"coral-button\" icon=\"check\" variant=\"minimal\"" +
        " class=\"cq-dialog-header-action cq-dialog-submit\" title=\"" + util.esc(util.t("Done")) + "\"></button>" +
        "</div>" + (theme ? "<span class=\"twu-Dialog-title\">" + util.esc(title) + "</span>" : util.esc(title)) +
        (theme ? "<span class=\"twu-Dialog-subtitle\">" + util.esc(util.pagePath(contentPath)) + "</span>" : "") +
        "</coral-dialog-header>";

    let hidden = "<input type=\"hidden\" name=\"_charset_\" value=\"utf-8\"/>";
    if (ctx.root.resourceType) {
        hidden += "<input type=\"hidden\" name=\"./sling:resourceType\" value=\"" + util.esc(ctx.root.resourceType) + "\"/>";
    }
    hidden += "<input type=\"hidden\" name=\"./jcr:lastModified\"/><input type=\"hidden\" name=\"./jcr:lastModifiedBy\"/>";

    // The server renders the content node's items straight into .cq-dialog-content.
    let content = node.content;
    let body = "";
    if (util.isNode(content)) {
        body = util.isNode(content.items) ? await ctx.renderChildren(content) : await ctx.render(content);
    }

    let formAttrs = util.attrs({
        "class": "coral-Form--vertical cq-dialog foundation-form foundation-layout-form",
        action: util.toUrlPath(contentPath),
        method: "post",
        "data-foundation-form-ajax": "true",
        "data-cq-dialog-pageeditor": "/editor.html" + util.pagePath(contentPath) + ".html",
        "data-touch-widget-ui": "true"
    });

    return "<!DOCTYPE html><html class=\"cq-dialog-page skipCoral2Validation\"><head><meta charset=\"utf-8\"><title>" +
        util.esc(title) + "</title>" + head + "</head><body class=\"coral--light\">" +
        "<coral-dialog class=\"" + dialogClass + "\" backdrop=\"none\"" +
        util.attrs({ trackingFeature: "aem:sites:components:dialogs:" + title.toLowerCase() }) + ">" +
        "<form" + formAttrs + ">" + header +
        "<coral-dialog-content>" + hidden + "<div class=\"cq-dialog-content\">" + body + "</div></coral-dialog-content>" +
        "</form></coral-dialog></body></html>";
});
