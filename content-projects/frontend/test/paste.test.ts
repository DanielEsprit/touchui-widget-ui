import { dialogFields, readField } from "../src/form";
import type { Field, Single, Tree, Value } from "../src/model";
import { pasteAll, pasteField } from "../src/pastemode";
import { changesBetween, fit, targetOf } from "../src/shape";
import { safeHtml, writeField } from "../src/write";

const wrap = (label: string, html: string) => "<div class='coral-Form-fieldwrapper'><label class='coral-Form-fieldlabel'>" + label + "</label>" + html + "</div>";
const text = (value: string | string[], type: Single["type"] = "String"): Single => ({ type, value });
const node = (props: Record<string, Single>, nodes: Record<string, Tree> = {}): Tree => ({ type: "Node", props, nodes });
const source = (name: string, value: Value, more: Record<string, Value> = {}): Field => ({ name, label: name, values: { [name]: value, ...more } });
const list = (name: string, composite: boolean, template: string) => "<coral-multifield data-granite-coral-multifield-name='./" + name + "'" +
    (composite ? " data-granite-coral-multifield-composite" : "") + "><template coral-multifield-template>" + template + "</template></coral-multifield>";

const DIALOG = wrap("Title", "<input name='./title' maxlength='10'>") +
    wrap("Number", "<coral-numberinput name='./n' min='0' max='100'><input type='number' name='./n'></coral-numberinput><input type='hidden' name='./n@TypeHint' value='Long'>") +
    wrap("Size", "<coral-select name='./size'><coral-select-item value='s'></coral-select-item><coral-select-item value='l'></coral-select-item></coral-select>") +
    wrap("Locked", "<input name='./locked' readonly value='x'>") +
    wrap("On", "<input type='checkbox' name='./on' value='true'><input type='hidden' name='./on@DefaultValue' value='false'><input type='hidden' name='./on@UseDefaultWhenMissing' value='true'>") +
    wrap("Rich", "<div class='cq-RichText'><input type='hidden' name='./rich' data-cq-richtext-input='true'><input type='hidden' name='./textIsRich' value='true'><div class='cq-RichText-editable'></div></div>") +
    wrap("Names", list("names", false, "<input name='./names'>")) +
    wrap("Links", list("links", true, wrap("Label", "<input name='./label'>") + wrap("New", "<input type='checkbox' name='./new' value='true' checked>") +
        wrap("Sub", list("sub", true, wrap("Text", "<input name='./text'>")))));

/** What Coral and AEM do for a multifield: items from the template, with names that start with the item's. */
function upgrade(root: Element): void {
    root.querySelectorAll("coral-multifield").forEach((el: any) => {
        const all = () => Array.from(el.children).filter((c: any) => c.tagName === "CORAL-MULTIFIELD-ITEM") as Element[];
        el.items = {
            clear: () => all().forEach((i) => i.remove()),
            add: (item: Element) => {
                const base = el.getAttribute("data-granite-coral-multifield-name");
                const at = all().length;
                item.appendChild(el.querySelector(":scope > template").content.cloneNode(true));
                if (el.hasAttribute("data-granite-coral-multifield-composite")) {
                    ["name", "data-granite-coral-multifield-name"].forEach((a) => item.querySelectorAll("[" + a + "]").forEach((c) =>
                        c.setAttribute(a, base + "/item" + at + "/" + c.getAttribute(a))));
                }
                el.appendChild(item);
                upgrade(item);
                return item;
            }
        };
    });
}

function dialog(): HTMLFormElement {
    document.body.innerHTML = "<form class='cq-dialog'>" + DIALOG + "</form>";
    const form = document.querySelector("form")!;
    upgrade(form);
    return form;
}

const field = (form: HTMLElement, name: string) => dialogFields(form).filter((f) => f.name === name)[0];
const issue = (form: HTMLElement, name: string, from: Field) => fit(from, targetOf(form, field(form, name))).issue;
const settle = async () => { for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 5)); } };
const LINKS = node({}, { item0: node({ label: text("A"), new: text("true") }, { sub: node({}, { item0: node({ text: text("deep") }) }) }), item3: node({ label: text("B") }) });

describe("whether a value fits a field", () => {
    it("takes a text under another name, not one that is too long or rich", () => {
        const form = dialog();
        expect(issue(form, "title", source("other", text("Hi")))).toBeUndefined();
        expect(issue(form, "title", source("title", text("much too long")))).toContain("at most 10");
        expect(issue(form, "title", source("r", text("<p>a</p>"), { textIsRich: text("true") }))).toContain("rich text");
        expect(issue(form, "title", source("title", text(["a", "b"])))).toContain("2 values");
        expect(issue(form, "locked", source("title", text("a")))).toContain("read only");
    });

    it("checks numbers, options and checkboxes", () => {
        const form = dialog();
        expect(issue(form, "n", source("n", text("5", "Long")))).toBeUndefined();
        expect(issue(form, "n", source("n", text("five")))).toContain("number");
        expect(issue(form, "n", source("n", text("500")))).toContain("range");
        expect(issue(form, "size", source("size", text("l")))).toBeUndefined();
        expect(issue(form, "size", source("size", text("xl")))).toContain("options");
        expect(issue(form, "on", source("x", text("false")))).toBeUndefined();
        expect(issue(form, "on", source("x", text("blue")))).toContain("checkbox");
    });

    it("compares the structure of multifields without items, at every level", () => {
        const form = dialog();
        expect(issue(form, "links", source("ctas", LINKS))).toBeUndefined();
        expect(issue(form, "links", source("links", node({}, { item0: node({ label: text("A"), icon: text("x") }) })))).toContain("no \"icon\"");
        expect(issue(form, "links", source("links", node({}, { item0: node({}, { sub: node({}, { item0: node({ other: text("x") }) }) }) })))).toContain("\"sub\": item 1 does not fit");
        expect(issue(form, "links", source("links", text(["a"])))).toContain("several properties");
        expect(issue(form, "names", source("links", LINKS))).toContain("single values");
        expect(issue(form, "names", source("tags", text(["a", "b"])))).toBeUndefined();
        expect(issue(form, "title", source("links", LINKS))).toContain("multifield");
    });
});

describe("writing into a dialog", () => {
    const write = async (form: HTMLElement, name: string, from: Field) => {
        const target = targetOf(form, field(form, name));
        await writeField(form, target, fit(from, target).values!);
        return readField(form, field(form, name)).values;
    };

    it("fills a nested multifield, and what the copy does not have stays unset", async () => {
        const values = await write(dialog(), "links", source("ctas", LINKS));
        expect(values.links).toEqual(node({}, { item0: node({ label: text("A"), new: text("true") }, { sub: node({}, { item0: node({ text: text("deep") }) }) }), item1: node({ label: text("B") }) }));
    });

    it("fills lists, checkboxes and rich text", async () => {
        const form = dialog();
        expect((await write(form, "names", source("names", text(["a", "b"])))).names).toEqual(text(["a", "b"]));
        expect((await write(form, "on", source("on", text("true")))).on).toEqual(text("true"));
        expect((await write(form, "rich", source("rich", text("<p>a <b>b</b></p>"), { textIsRich: text("true") }))).rich).toEqual(text("<p>a <b>b</b></p>"));
    });

    it("keeps the old value when the field does not take the new one", async () => {
        const form = dialog();
        const input = form.querySelector<HTMLInputElement>("[name='./title']")!;
        input.value = "old";
        input.addEventListener("change", () => { if (input.value === "new") { input.value = ""; } });
        await expect(write(form, "title", source("title", text("new")))).rejects.toThrow("did not accept");
        expect(input.value).toBe("old");
    });

    it("takes what could run out of rich text", () => {
        expect(safeHtml("<p onclick='x()'>a<img src=x onerror=alert(1)><a href=' java\nscript:x()'>b</a><script>x</script></p>")).toBe("<p>a<img src=\"x\"><a>b</a></p>");
    });
});

describe("pasting", () => {
    beforeEach(() => vi.stubGlobal("alert", vi.fn()));
    afterEach(() => vi.unstubAllGlobals());

    it("puts a value into the field that is clicked, says why others cannot take it, and undoes it", async () => {
        const form = dialog();
        const title = form.querySelector<HTMLInputElement>("[name='./title']")!;
        title.value = "old";
        pasteField(form, source("headline", text("New")));
        const box = (name: string) => field(form, name).el.querySelector<HTMLElement>(":scope > .twu-Copy-box")!;
        expect(box("links").getAttribute("aria-disabled")).toBe("true");
        box("links").click();
        expect(form.querySelector(".twu-Copy-count")!.textContent).toContain("cannot take it");
        box("title").click();
        // nothing is changed before the preview was confirmed
        const preview = document.querySelector<HTMLElement>(".twu-Projects-modal")!;
        expect([".is-before", ".is-after"].map((c) => preview.querySelector(c)!.textContent)).toEqual(["old", "New"]);
        expect(title.value).toBe("old");
        preview.querySelector<HTMLElement>("[data-button='1']")!.click();
        await settle();
        expect(title.value).toBe("New");
        expect(form.querySelector(".twu-Copy-box, [inert]")).toBeNull();
        form.querySelector<HTMLElement>("[data-do=undo]")!.click();
        await settle();
        expect(title.value).toBe("old");
        expect(form.querySelector(".twu-Copy-bar")).toBeNull();
    });

    it("offers the fields in the items of a multifield for a single value", async () => {
        const form = dialog();
        await writeField(form, targetOf(form, field(form, "links")), { links: node({}, { item0: node({ label: text("A") }) }) });
        pasteField(form, source("headline", text("New")));
        form.querySelector<HTMLElement>("[name='./links/item0/./label'] ~ .twu-Copy-box")!.click();
        document.querySelector<HTMLElement>(".twu-Projects-modal [data-button='1']")!.click();
        await settle();
        expect(form.querySelector<HTMLInputElement>("[name='./links/item0/./label']")!.value).toBe("New");
    });

    it("cancels at the preview, and shows only what changes in a multifield", async () => {
        const form = dialog();
        const one = (label: string) => node({}, { item0: node({ label: text(label) }), item1: node({ label: text("same") }) });
        await writeField(form, targetOf(form, field(form, "links")), { links: one("A") });
        pasteField(form, source("links", one("B")));
        const click = (selector: string) => document.querySelector<HTMLElement>(selector)!.click();
        click("[data-do=likely]");
        expect(Array.from(document.querySelectorAll(".twu-Projects-change tbody td")).map((c) => c.textContent)).toEqual(["links/item0/label", "A", "B"]);
        click(".twu-Projects-modal [data-button='0']");
        await settle();
        expect(readField(form, field(form, "links")).values.links).toEqual(one("A"));
        // still choosing a field
        expect(form.querySelector(".twu-Copy-box")).not.toBeNull();
    });

    it("says why when nothing can take the value", () => {
        const form = dialog();
        pasteField(form, source("cards", node({}, { item0: node({ icon: text("x") }) })));
        expect(form.querySelector(".twu-Copy-count")!.textContent).toContain("No field here can take");
        field(form, "links").el.querySelector<HTMLElement>(":scope > .twu-Copy-box")!.click();
        expect(form.querySelector(".twu-Copy-count")!.textContent).toContain("no \"icon\" in its items (label, new, sub)");
    });

    it("fills in a whole component, without what does not fit", async () => {
        const form = dialog();
        const copy = { type: "t", title: "T", path: "/a", pageTitle: "", origin: "", fields: [source("title", text("New")), source("n", text("999")), source("gone", text("x")), source("links", LINKS)] };
        pasteAll(form, { path: "/b", type: "t", title: "T" }, copy, "exact");
        const root = document.querySelector<HTMLElement>(".twu-Projects-modal")!;
        expect(root.querySelectorAll("[data-field]:checked").length).toBe(2);
        expect(root.textContent).toContain("The dialog has no such field");
        root.querySelector<HTMLElement>("[data-button='1']")!.click();
        await settle();
        const now = (name: string) => readField(form, field(form, name)).values;
        expect(now("title").title).toEqual(text("New"));
        expect(changesBetween(now("links"), { links: LINKS }).filter((c) => /item0/.test(c.name))).toEqual([]);
        expect(now("n").n).toBeNull();
        expect(form.querySelector(".twu-Copy-count")!.textContent).toBe("Pasted into 2 fields");
    });
});
