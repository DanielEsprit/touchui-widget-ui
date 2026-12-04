import dialogJson from "./fixtures/showcase-dialog.json";
import contentJson from "./fixtures/showcase-content.json";
import { renderDialogFromJson } from "../src/core/dialog";
import "../src/widgets";
import { fieldNames, mockFetch, parse } from "./helpers";

const DIALOG = "/mnt/override/apps/mysite/components/dialogshowcase/_cq_dialog";
const CONTENT = "/content/mysite/us/en/dialog-showcase/jcr:content/root/container/container/dialogshowcase";

const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));

function render() {
    return renderDialogFromJson(clone(dialogJson), clone(contentJson), {
        dialogPath: DIALOG, contentPath: CONTENT, resourceType: "mysite/components/dialogshowcase"
    });
}

describe("rendering the showcase dialog", () => {
    let calls: string[];

    beforeEach(() => {
        calls = mockFetch((url) => {
            // the one datasource field is rendered on the server
            if (url.indexOf("/selectDatasource.html") >= 0) {
                return { body: "<coral-select name=\"./selectDatasource\"><coral-select-item value=\"en\">English</coral-select-item>" +
                    "<coral-select-item value=\"fr\">French</coral-select-item></coral-select>" };
            }
            if (url.indexOf("/content/cq:tags") >= 0 || url.indexOf("/content/cq%3Atags") >= 0 || url.indexOf("/_jcr_content") < 0 && url.endsWith(".json")) {
                return { body: { "jcr:title": url.split("/").pop()!.replace(".json", "") } };
            }
            return undefined;
        }).calls;
    });

    it("produces the dialog document the editor expects", async () => {
        const doc = parse(await render());
        const dialog = doc.querySelector("coral-dialog")!;
        expect(dialog.className).toContain("cq-Dialog");
        expect(dialog.className).toContain("twu-theme-cards");
        const form = dialog.querySelector("form.cq-dialog")!;
        expect(form.getAttribute("action")).toBe(CONTENT.replace("jcr:content", "_jcr_content"));
        expect(form.hasAttribute("data-touch-widget-ui")).toBe(true);
        expect(doc.querySelector("input[name='./sling:resourceType']")!.getAttribute("value")).toBe("mysite/components/dialogshowcase");
        expect(doc.querySelector(".cq-dialog-content > coral-tabview")).not.toBeNull();
    });

    it("renders every field of the dialog", async () => {
        const doc = parse(await render());
        const names = fieldNames(doc);
        expect(names.length).toBeGreaterThanOrEqual(60);
        for (const name of ["./textfield", "./richtext", "./selectDatasource", "./cq:tags", "./image/fileReference"]) {
            expect(names).toContain(name);
        }
        // composite multifields carry their name on the element, not on an input
        const multifields = Array.from(doc.querySelectorAll("coral-multifield"))
            .map((m) => m.getAttribute("data-granite-coral-multifield-name"));
        expect(multifields).toEqual(expect.arrayContaining(["./links", "./sections"]));
    });

    it("applies the stored values", async () => {
        const doc = parse(await render());
        expect(doc.querySelector("input[name='./textfieldReadOnly']")!.getAttribute("value")).toBe("Read only value");
        expect(doc.querySelector("coral-datepicker[name='./datepickerTime']")!.getAttribute("value")).toBe("2026-12-03T14:30:00.000Z");
        // server-rendered datasource field gets the stored value applied client-side
        const fr = doc.querySelector("coral-select[name='./selectDatasource'] coral-select-item[value='fr']")!;
        expect(fr.hasAttribute("selected")).toBe(true);
        expect(calls.some((u) => u.indexOf("/selectDatasource.html") >= 0)).toBe(true);
    });

    it("renders one item per stored composite multifield entry", async () => {
        const doc = parse(await render());
        const links = doc.querySelector("coral-multifield[data-granite-coral-multifield-name='./links']")!;
        const stored = Object.keys((contentJson as any).links || {}).filter((k) => typeof (contentJson as any).links[k] === "object");
        expect(links.querySelectorAll(":scope > coral-multifield-item").length).toBe(stored.length);
        expect(links.querySelector(":scope > template[coral-multifield-template]")).not.toBeNull();
    });
});
