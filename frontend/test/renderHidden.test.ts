import { Context } from "../src/core/context";
import { util } from "../src/core/util";
import { DialogSearch } from "../src/features/search";
import "../src/widgets";

const F = "granite/ui/components/coral/foundation/";

async function render(node: Record<string, unknown>, data: Record<string, unknown> = {}): Promise<HTMLElement> {
    util.annotate(node, "/apps/x/cq:dialog/content", "content");
    const ctx = new Context({ data, contentPath: "/content/x", dialogPath: "/apps/x/cq:dialog" });
    const host = document.createElement("div");
    host.innerHTML = await ctx.render(node);
    return host;
}

const field = (name: string, extra: Record<string, unknown> = {}) =>
    Object.assign({ "sling:resourceType": F + "form/textfield", name, fieldLabel: name.substring(2) }, extra);

describe("renderHidden", () => {
    it("renders the field, with its stored value, but hidden", async () => {
        const host = await render({
            "sling:resourceType": F + "container",
            items: { a: field("./shown"), b: field("./secret", { renderHidden: true }) }
        }, { secret: "kept" });

        const input = host.querySelector<HTMLInputElement>("input[name='./secret']")!;
        expect(input.getAttribute("value")).toBe("kept"); // still submitted with the form
        const wrapper = input.closest(".coral-Form-fieldwrapper")!;
        expect(wrapper.hasAttribute("hidden")).toBe(true);
        expect(wrapper.classList.contains("twu-renderHidden")).toBe(true);
        expect(host.querySelector("input[name='./shown']")!.closest("[hidden]")).toBeNull();
    });

    it("accepts \"true\" and ignores false", async () => {
        const host = await render({
            "sling:resourceType": F + "container",
            items: { a: field("./a", { renderHidden: "true" }), b: field("./b", { renderHidden: "false" }) }
        });
        expect(host.querySelector("input[name='./a']")!.closest("[hidden]")).not.toBeNull();
        expect(host.querySelector("input[name='./b']")!.closest("[hidden]")).toBeNull();
    });

    it("hides whole containers", async () => {
        const host = await render({
            "sling:resourceType": F + "container",
            items: { box: { "sling:resourceType": F + "well", renderHidden: true, items: { a: field("./inner") } } }
        });
        expect(host.querySelector("input[name='./inner']")!.closest(".twu-renderHidden")).not.toBeNull();
    });

    it("hides options of selects and radio groups", async () => {
        const host = await render({
            "sling:resourceType": F + "container",
            items: {
                s: { "sling:resourceType": F + "form/select", name: "./s", items: {
                    a: { value: "a", text: "A" }, b: { value: "b", text: "B", renderHidden: true } } },
                r: { "sling:resourceType": F + "form/radiogroup", name: "./r", items: {
                    a: { value: "a", text: "A" }, b: { value: "b", text: "B", renderHidden: true } } }
            }
        });
        expect(host.querySelector("coral-select-item[value='b']")!.hasAttribute("hidden")).toBe(true);
        expect(host.querySelector("coral-select-item[value='a']")!.hasAttribute("hidden")).toBe(false);
        expect(host.querySelector("coral-radio[value='b']")!.classList.contains("twu-renderHidden")).toBe(true);
    });

    it("hides tabs and opens the first visible one", async () => {
        const host = await render({
            "sling:resourceType": F + "tabs",
            items: {
                one: { "sling:resourceType": F + "container", "jcr:title": "One", renderHidden: true, items: { a: field("./a") } },
                two: { "sling:resourceType": F + "container", "jcr:title": "Two", items: { b: field("./b") } }
            }
        });
        const tabs = host.querySelectorAll("coral-tab");
        expect(tabs[0].hasAttribute("hidden")).toBe(true);
        expect(tabs[0].hasAttribute("selected")).toBe(false);
        expect(tabs[1].hasAttribute("selected")).toBe(true);
        expect(host.querySelectorAll("coral-panel")[0].hasAttribute("hidden")).toBe(true);
    });

    it("hides accordion items", async () => {
        const host = await render({
            "sling:resourceType": F + "accordion",
            items: { one: { "sling:resourceType": F + "container", "jcr:title": "One", renderHidden: true, items: { a: field("./a") } } }
        });
        expect(host.querySelector("coral-accordion-item")!.hasAttribute("hidden")).toBe(true);
    });

    it("keeps hidden fields out of the property search", async () => {
        const host = await render({
            "sling:resourceType": F + "container",
            items: { a: field("./title"), b: field("./titleSecret", { renderHidden: true }) }
        });
        document.body.innerHTML = "<form class='cq-dialog'><coral-dialog-header></coral-dialog-header>" +
            "<div class='cq-dialog-content'>" + host.innerHTML + "</div></form>";
        const search = new DialogSearch(document.querySelector("form")!);
        expect(search.search("title").map((r) => r.name)).toEqual(["./title"]);
    });
});
