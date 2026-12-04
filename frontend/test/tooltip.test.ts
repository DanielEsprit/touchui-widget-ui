import { renderDialogFromJson } from "../src/core/dialog";
import "../src/widgets";
import { OPEN_DELAY, fieldHelp, fieldInfoHtml, helpText, installTooltips, normalize, pageHref, safeUrl } from "../src/core/tooltip";
import { mockFetch, parse } from "./helpers";

const TEXTFIELD = "granite/ui/components/coral/foundation/form/textfield";

function dialog(items: Record<string, unknown>) {
    return {
        "jcr:title": "Tips",
        "sling:resourceType": "cq/gui/components/authoring/dialog",
        content: {
            "sling:resourceType": "granite/ui/components/coral/foundation/container",
            items
        }
    };
}

async function render(items: Record<string, unknown>) {
    return parse(await renderDialogFromJson(dialog(items) as any, {}, {
        dialogPath: "/apps/x/cq:dialog", contentPath: "/content/x/jcr:content/c", resourceType: "x/c"
    }));
}

describe("rich field tooltips", () => {
    beforeEach(() => {
        mockFetch(() => undefined);
    });

    it("keeps the plain fieldDescription property as Granite's text tooltip", async () => {
        const doc = await render({ a: { "sling:resourceType": TEXTFIELD, name: "./a", fieldDescription: "Plain <b>help</b>" } });
        const tip = doc.querySelector("coral-tooltip")!;
        expect(tip.classList.contains("twu-Tooltip")).toBe(false);
        expect(tip.textContent).toBe("Plain <b>help</b>");
        expect(doc.querySelector(".coral-Form-fieldinfo")!.getAttribute("aria-describedby")).toBe(tip.id);
    });

    it("renders a fieldDescription node as a card with title, text, image and link", async () => {
        const doc = await render({
            a: {
                "sling:resourceType": TEXTFIELD, name: "./a", fieldLabel: "A",
                fieldDescription: {
                    "jcr:primaryType": "nt:unstructured",
                    "jcr:title": "Page title",
                    text: "Line one\nLine <two>",
                    image: "/content/dam/help.png",
                    imageAlt: "Example",
                    ctaText: "Style guide",
                    ctaLink: "/content/site/guide",
                    ctaTarget: "_blank",
                    placement: "right"
                }
            }
        });
        const tip = doc.querySelector("coral-tooltip.twu-Tooltip")!;
        expect(tip.getAttribute("placement")).toBe("right");
        expect(tip.getAttribute("interaction")).toBe("off");
        expect(tip.getAttribute("within")).toBe("viewport");
        expect(tip.querySelector(".twu-Tooltip-title")!.textContent).toBe("Page title");
        expect(tip.querySelector(".twu-Tooltip-text")!.innerHTML).toBe("Line one<br>Line &lt;two&gt;");
        const img = tip.querySelector("img")!;
        expect(img.getAttribute("src")).toBe("/content/dam/help.png");
        expect(img.getAttribute("alt")).toBe("Example");
        const cta = tip.querySelector("a.twu-Tooltip-cta")!;
        expect(cta.getAttribute("href")).toBe("/content/site/guide.html");
        expect(cta.getAttribute("target")).toBe("_blank");
        expect(cta.getAttribute("rel")).toBe("noopener noreferrer");
        expect(doc.querySelector(".coral-Form-fieldinfo")!.classList.contains("twu-Tooltip-trigger")).toBe(true);
    });

    it("uses what the resolver computed", () => {
        const tip = normalize({
            "twu:tooltip": true, title: "T", image: "/content/dam/a.jpg",
            imageSrc: "/content/dam/a.jpg/_jcr_content/renditions/web.jpeg",
            ctaLabel: "Go", ctaLink: "/content/missing", ctaHref: "/content/missing"
        });
        expect(tip.imageSrc).toBe("/content/dam/a.jpg/_jcr_content/renditions/web.jpeg");
        expect(tip.ctaHref).toBe("/content/missing");
    });

    it("wraps a checkbox's rich tooltip too", async () => {
        const doc = await render({
            c: {
                "sling:resourceType": "granite/ui/components/coral/foundation/form/checkbox", name: "./c", text: "C",
                fieldDescription: { description: "Why tick it" }
            }
        });
        expect(doc.querySelector("coral-tooltip.twu-Tooltip .twu-Tooltip-text")!.textContent).toBe("Why tick it");
    });

    it("ignores an empty node and unsafe links", () => {
        expect(fieldHelp({ fieldDescription: { "jcr:primaryType": "nt:unstructured" } })).toBeNull();
        expect(safeUrl("javascript:alert(1)")).toBeUndefined();
        expect(safeUrl(" JavaScript:x")).toBeUndefined();
        expect(safeUrl("data:text/html,x")).toBeUndefined();
        expect(safeUrl("https://x.org")).toBe("https://x.org");
        expect(safeUrl("#top")).toBe("#top");
        const html = fieldInfoHtml("d1", { title: "T", ctaLabel: "Go", ctaHref: safeUrl("javascript:x") });
        expect(html).not.toContain("<a");
    });

    it("adds .html to page links only", () => {
        expect(pageHref("/content/site/a?x=1#y")).toBe("/content/site/a.html?x=1#y");
        expect(pageHref("/content/site/a.html")).toBe("/content/site/a.html");
        expect(pageHref("/content/dam/a")).toBe("/content/dam/a");
        expect(pageHref("https://x.org/a")).toBe("https://x.org/a");
    });

    it("gives plain text for search and aria", () => {
        expect(helpText({ title: "T", description: "D", ctaLabel: "C" })).toBe("T - D - C");
        expect(helpText("plain")).toBe("plain");
        expect(helpText(null)).toBe("");
    });

    it("does not open when the pointer only passes over the icon", async () => {
        installTooltips();
        document.body.innerHTML = "<div>" + fieldInfoHtml("tip2", { title: "T" }) + "</div>";
        const icon = document.querySelector(".twu-Tooltip-trigger")!;
        const tip = document.getElementById("tip2") as HTMLElement & { open?: boolean };
        icon.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 200));
        icon.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
        await new Promise((r) => setTimeout(r, OPEN_DELAY));
        expect(tip.open).toBeFalsy();
    });

    it("puts the image under the description", () => {
        const html = fieldInfoHtml("d2", { title: "T", description: "D", imageSrc: "/a.png", ctaLabel: "Go", ctaHref: "/x" });
        const text = html.indexOf("twu-Tooltip-text");
        const media = html.indexOf("twu-Tooltip-media");
        expect(text).toBeGreaterThan(html.indexOf("twu-Tooltip-title"));
        expect(media).toBeGreaterThan(text);
        expect(html.indexOf("twu-Tooltip-cta")).toBeGreaterThan(media);
    });

    it("opens on hover, pins on click and closes on Escape", async () => {
        installTooltips();
        document.body.innerHTML = "<div class=\"field\">" + fieldInfoHtml("tip1", { title: "T", description: "D" }) + "</div>";
        const icon = document.querySelector(".twu-Tooltip-trigger")!;
        const tip = document.getElementById("tip1") as HTMLElement & { open?: boolean };

        icon.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        // opens only after hovering for OPEN_DELAY
        expect(tip.open).toBeFalsy();
        await new Promise((r) => setTimeout(r, OPEN_DELAY + 50));
        expect(tip.open).toBe(true);
        // an open card is moved out of the dialog so nothing clips it
        expect(tip.parentElement).toBe(document.body);
        expect((tip as any).target).toBe(icon);
        expect(icon.getAttribute("aria-expanded")).toBe("true");

        icon.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        icon.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
        await new Promise((r) => setTimeout(r, 300));
        expect(tip.open).toBe(true);

        tip.setAttribute("open", "");
        icon.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(tip.open).toBe(false);
        expect(icon.getAttribute("aria-expanded")).toBe("false");
        await new Promise((r) => setTimeout(r, 250));
        expect(icon.nextElementSibling).toBe(tip);
    });
});
