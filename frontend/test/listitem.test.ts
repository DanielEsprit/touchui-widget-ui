import { renderDialogFromJson } from "../src/core/dialog";
import "../src/widgets";
import { listItemHtml, listItemParts } from "../src/core/listitem";
import { mockFetch, parse } from "./helpers";

const items = {
    hero: {
        text: "Hero", value: "hero", description: "Full-width image", image: "/content/dam/hero.png",
        imageSrc: "/content/dam/hero.png/_jcr_content/renditions/cq5dam.thumbnail.140.100.png", imageAlt: "Hero", badge: "Popular"
    },
    plain: { text: "Plain <b>", value: "plain" }
};

async function render(type: string) {
    const dialog = {
        "sling:resourceType": "cq/gui/components/authoring/dialog",
        content: {
            "sling:resourceType": "granite/ui/components/coral/foundation/container",
            items: { f: { "sling:resourceType": type, name: "./f", fieldLabel: "F", items } }
        }
    };
    return parse(await renderDialogFromJson(dialog as any, {}, {
        dialogPath: "/apps/x/cq:dialog", contentPath: "/content/x/jcr:content/c", resourceType: "x/c"
    }));
}

describe("rich list items", () => {
    beforeEach(() => {
        mockFetch(() => undefined);
    });

    it("leaves plain options as text", () => {
        expect(listItemParts(items.plain)).toBeNull();
        expect(listItemHtml(items.plain)).toBe("Plain &lt;b&gt;");
    });

    it("builds image, title, description and badge", () => {
        const el = document.createElement("div");
        el.innerHTML = listItemHtml(items.hero);
        expect(el.querySelector("img")!.getAttribute("src")).toBe(items.hero.imageSrc);
        expect(el.querySelector("img")!.getAttribute("alt")).toBe("Hero");
        expect(el.querySelector(".twu-ListItem-title")!.textContent).toBe("Hero");
        expect(el.querySelector(".twu-ListItem-description")!.textContent).toBe("Full-width image");
        expect(el.querySelector(".twu-ListItem-badge")!.textContent).toBe("Popular");
    });

    it("falls back to the image path and drops unsafe ones", () => {
        expect(listItemParts({ text: "A", image: "/content/dam/a.png" })!.imageSrc).toBe("/content/dam/a.png");
        expect(listItemParts({ text: "A", image: "javascript:alert(1)", description: "d" })!.imageSrc).toBeUndefined();
    });

    it("renders rich options in a select", async () => {
        const doc = await render("granite/ui/components/coral/foundation/form/select");
        const hero = doc.querySelector("coral-select-item[value=hero]")!;
        expect(hero.querySelector(".twu-ListItem-image")).not.toBeNull();
        expect(doc.querySelector("coral-select-item[value=plain]")!.textContent).toBe("Plain <b>");
    });

    it("renders rich options in an autocomplete, with the plain text to display", async () => {
        const doc = await render("granite/ui/components/coral/foundation/form/autocomplete");
        const li = doc.querySelector("li[data-value=hero]")!;
        expect(li.querySelector(".twu-ListItem-description")!.textContent).toBe("Full-width image");
        expect(li.getAttribute("data-display")).toBe("Hero");
    });
});
