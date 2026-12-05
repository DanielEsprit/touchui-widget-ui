/*
 * Rich list items
 *
 * An option of a select or an autocomplete is usually one line of text. Give its item node an
 * image, a description or a badge and it becomes a small card in the list:
 *
 *   <items jcr:primaryType="nt:unstructured">
 *       <hero jcr:primaryType="nt:unstructured"
 *           text="Hero"
 *           value="hero"
 *           description="Full-width image with the title on top"
 *           image="/content/dam/site/layouts/hero.png"
 *           imageAlt="Hero layout"
 *           badge="Popular"/>
 *   </items>
 *
 * The dialog resolver adds "imageSrc", the DAM thumbnail rendition of the image. The selected
 * option in a select's button keeps only the image and the text (see styles/tooltip.css).
 */
import { util } from "./util";
import { safeUrl } from "./tooltip";
import type { DialogNode } from "./types";

function str(item: DialogNode, ...names: string[]): string | undefined {
    for (const name of names) {
        const v = item[name];
        if (v !== undefined && v !== null && typeof v !== "object" && String(v).trim()) {
            return String(v).trim();
        }
    }
    return undefined;
}

export interface ListItemParts {
    text: string;
    description?: string;
    imageSrc?: string;
    imageAlt?: string;
    badge?: string;
}

/** The parts of a rich option, or null for a plain one. */
export function listItemParts(item: DialogNode): ListItemParts | null {
    const description = util.t(str(item, "description", "subtitle"));
    const imageSrc = safeUrl(str(item, "imageSrc", "image"));
    const badge = util.t(str(item, "badge"));
    if (!description && !imageSrc && !badge) {
        return null;
    }
    return {
        text: util.t(str(item, "text") || ""),
        description,
        imageSrc,
        imageAlt: util.t(str(item, "imageAlt")),
        badge
    };
}

/** The content of an option: its escaped text, or the markup of a rich option. */
export function listItemHtml(item: DialogNode): string {
    const parts = listItemParts(item);
    if (!parts) {
        return util.esc(util.t(item.text || ""));
    }
    let html = "<span class=\"twu-ListItem\">";
    if (parts.imageSrc) {
        html += "<img" + util.attrs({
            "class": "twu-ListItem-image", src: parts.imageSrc, alt: parts.imageAlt || "", loading: "lazy"
        }) + ">";
    }
    html += "<span class=\"twu-ListItem-body\"><span class=\"twu-ListItem-title\">" + util.esc(parts.text) + "</span>";
    if (parts.description) {
        html += "<span class=\"twu-ListItem-description\">" + util.esc(parts.description) + "</span>";
    }
    html += "</span>";
    if (parts.badge) {
        html += "<span class=\"twu-ListItem-badge\">" + util.esc(parts.badge) + "</span>";
    }
    return html + "</span>";
}
