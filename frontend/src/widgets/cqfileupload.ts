/*
 * cq/gui/components/authoring/dialog/fileupload - image/asset upload with drag-and-drop
 * from the Assets panel. The editor's fileupload JS draws the thumbnail from fileReference.
 */
import { register } from "../core/namespace";
import { util } from "../core/util";
import type { Context } from "../core/context";
import type { DialogNode } from "../core/types";

register("cq/gui/components/authoring/dialog/fileupload", function cqfileupload(node: DialogNode, ctx: Context) {
    let f = ctx.field(node, { forceWrap: true });
    let contentPath = util.toRepoPath(ctx.root.contentPath);
    let name = node.name || "./file";
    let rel = util.nameSegments(name).join("/");
    let tmpName = name + ".sftmp";
    let tmpPath = contentPath + "/" + rel + ".sftmp";
    let fileNameParam = node.fileNameParameter || "./fileName";
    let fileRefParam = node.fileReferenceParameter || "./fileReference";
    let fileName = util.first(util.getByName(ctx.data, fileNameParam));
    let fileRef = util.first(util.getByName(ctx.data, fileRefParam));
    let allowUpload = util.bool(node.allowUpload, true);
    let dir = rel.indexOf("/") > 0 ? "./" + rel.substring(0, rel.lastIndexOf("/")) + "/" : "./";

    let attrs = ctx.commonAttrs(node, {
        "class": ["coral-Form-field", "cq-FileUpload", node["class"]],
        name: name,
        async: true,
        "data-foundation-validation": true,
        accept: node.mimeTypes ? [].concat(node.mimeTypes).join(",") : undefined,
        action: util.toUrlPath(contentPath),
        "data-cq-fileupload-temporaryfilename": tmpName,
        "data-cq-fileupload-temporaryfiledelete": tmpName + "@Delete",
        "data-cq-fileupload-temporaryfilepath": tmpPath,
        "data-cq-fileupload-allowupload": allowUpload,
        "data-cq-fileupload-allowdrop": util.bool(node.allowDrop, true),
        "data-cq-fileupload-filereference": fileRef,
        sizelimit: node.sizeLimit,
        labelledby: f.labelledby,
        role: "group"
    });

    let html = "<coral-fileupload" + util.attrs(attrs) + ">" +
        "<div coral-fileupload-dropzone=\"\" class=\"cq-FileUpload-thumbnail\">" +
        "<div class=\"cq-FileUpload-thumbnail-img\" data-cq-fileupload-thumbnail-img></div>" +
        "<button class=\"cq-FileUpload-edit\" data-cq-fileupload-viewinadminuri=\"/assetdetails.html{+item}\" type=\"button\" disabled=\"\"" +
        " autocomplete=\"off\" is=\"coral-button\" variant=\"quiet\">" + util.esc(util.t("Edit")) + "</button>" +
        "<button type=\"button\" class=\"cq-FileUpload-clear\" is=\"coral-button\" variant=\"quiet\" coral-fileupload-clear>" +
        util.esc(util.t("Clear")) + "</button>" +
        "<button type=\"button\" class=\"cq-FileUpload-picker\" is=\"coral-button\" variant=\"quiet\" aria-haspopup=\"dialog\">" +
        util.esc(util.t("Pick")) + "</button>" +
        "<div class=\"cq-FileUpload-thumbnail-dropHere\">" +
        "<button type=\"button\" is=\"coral-button\" variant=\"quiet\" aria-label=\"" + util.esc(util.t("Pick an asset")) +
        "\" aria-haspopup=\"dialog\" icon=\"image\" class=\"cq-FileUpload-icon cq-FileUpload-picker\"></button>" +
        "<span class=\"cq-FileUpload-label\">" + util.esc(util.t("Drop an asset here or")) + " " +
        (allowUpload ? "<a tabindex=\"0\" class=\"coral-Link cq-FileUpload-browse\" coral-fileupload-select>" +
            util.esc(util.t("browse")) + "</a> " + util.esc(util.t("for a file to upload.")) : "") +
        "</span></div></div>" +
        "<input" + util.attrs({ type: "hidden", name: fileNameParam, "data-cq-fileupload-parameter": "filename",
            value: fileName, disabled: fileName ? undefined : "disabled" }) + ">" +
        "<input" + util.attrs({ type: "hidden", name: fileRefParam, "data-cq-fileupload-parameter": "filereference",
            value: fileRef, disabled: fileRef ? undefined : "disabled" }) + ">" +
        "<input" + util.attrs({ type: "hidden", name: name + "@Delete", "data-cq-fileupload-parameter": "filedelete", disabled: "disabled" }) + ">" +
        "<input" + util.attrs({ type: "hidden", name: name + "@MoveFrom", "data-cq-fileupload-parameter": "filemovefrom",
            value: tmpPath, disabled: "disabled" }) + ">" +
        "<input" + util.attrs({ type: "hidden", name: dir + "jcr:lastModified" }) + ">" +
        "<input" + util.attrs({ type: "hidden", name: dir + "jcr:lastModifiedBy" }) + ">" +
        "</coral-fileupload>";
    return f.wrap(html);
});
