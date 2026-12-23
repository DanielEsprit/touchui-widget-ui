import { rememberValue } from "../src/buffer";
import { installPasteMenu } from "../src/pastemenu";

const settle = async () => { for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 2)); } };
const wrap = (label: string, html: string) => "<div class='coral-Form-fieldwrapper'><label class='coral-Form-fieldlabel'>" + label + "</label>" + html + "</div>";
const text = (value: string) => ({ type: "String" as const, value });
const field = (name: string, value: string) => ({ name, label: name, values: { [name]: text(value) } });
const input = (name: string) => document.querySelector<HTMLInputElement>("[name='./" + name + "']")!;
const confirm = () => document.querySelector<HTMLElement>(".twu-Projects-modal [data-button='1']")!.click();
const rightClick = (el: Element) => {
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e.defaultPrevented;
};

installPasteMenu(() => undefined);

describe("the right-click menu of a dialog's field", () => {
    beforeEach(() => {
        const stored = new Map<string, string>();
        vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) });
        vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ entries: [{ id: "e", project: "p", projectTitle: "Spring", type: "t", title: "Teaser", path: "/x", pageTitle: "Home",
            fields: [field("other", "Another"), field("title", "The title <b>"), field("long", "far too long for it")] }] }), { status: 200 }))));
        document.body.innerHTML = "<form class='cq-dialog' action='/content/a/jcr:content/root/teaser'><input type='hidden' name='./sling:resourceType' value='t'>" +
            wrap("Title", "<input name='./title' maxlength='15' value='old'>") + wrap("Number", "<coral-numberinput name='./n'><input type='number' name='./n'></coral-numberinput>") +
            wrap("Locked", "<input name='./locked' readonly>") + "</form>";
    });
    afterEach(() => vi.unstubAllGlobals());

    it("pastes the value that was copied last", async () => {
        rememberValue(field("a", "copied"));
        expect(rightClick(input("title"))).toBe(true);
        const button = document.querySelector<HTMLButtonElement>(".twu-Projects-popup [data-n='0']")!;
        expect(button.textContent).toBe("Paste “copied”");
        button.click();
        confirm();
        await settle();
        expect(input("title").value).toBe("copied");
        rightClick(input("n"));
        expect(document.querySelector<HTMLButtonElement>(".twu-Projects-popup [data-n='0']")!.disabled).toBe(true);
    });

    it("lists only what fits, the same field first", async () => {
        rightClick(input("title"));
        document.querySelector<HTMLElement>(".twu-Projects-popup [data-n='0']")!.click();
        await settle();
        const found = Array.from(document.querySelectorAll<HTMLElement>(".is-picker [data-n]"));
        expect(found.map((b) => b.querySelector(".twu-Projects-popupText")!.textContent)).toEqual(["The title <b>", "Another"]);
        found[0].click();
        confirm();
        await settle();
        expect(input("title").value).toBe("The title <b>");
        expect(document.querySelector(".twu-Projects-popup")).toBeNull();
    });

    it("leaves the browser's menu where nothing can be pasted, and adds to the menu of others", () => {
        expect(rightClick(input("locked"))).toBe(false);
        const items: { title: string }[] = [];
        input("title").dispatchEvent(new CustomEvent("twu-context-menu", { bubbles: true, detail: { items } }));
        expect(items.map((i) => i.title)).toEqual(["Paste from content projects"]);
    });
});
