import { copies, parseCopy } from "../src/buffer";
import { addCopyMode } from "../src/copymode";
import { closePanel, openPanel, targetChanged } from "../src/panel";

const PATH = "/content/site/home/jcr:content/root/teaser";
const settle = async () => { for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 0)); } };
let clip = "";
let calls: { url: string; params: URLSearchParams }[] = [];

function serve(answers: (params: URLSearchParams) => unknown): void {
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
        const params = new URLSearchParams(init?.body ? Array.from(init.body as FormData) as [string, string][] : url.split("?")[1] || "");
        calls.push({ url, params });
        return Promise.resolve(new Response(JSON.stringify(url.indexOf("csrf") > 0 ? { token: "t" } : answers(params)), { status: 200 }));
    }));
}

function dialog(): HTMLFormElement {
    document.body.innerHTML = "<form class='cq-dialog' action='/content/site/home/_jcr_content/root/teaser'><coral-dialog-header><div class='cq-dialog-actions'></div></coral-dialog-header>" +
        "<coral-dialog-content><input type='hidden' name='./sling:resourceType' value='site/components/teaser'>" +
        "<div class='coral-Form-fieldwrapper'><label class='coral-Form-fieldlabel'>Title</label><input name='./jcr:title' value='Hi &lt;b&gt;'></div>" +
        "<div class='coral-Form-fieldwrapper'><label class='coral-Form-fieldlabel'>Text</label><input name='./text' value=''></div></coral-dialog-content></form>";
    return document.querySelector("form")!;
}

const click = (selector: string) => document.querySelector<HTMLElement>(selector)!.click();

describe("the page editor", () => {
    beforeEach(() => {
        clip = "";
        calls = [];
        // Node's own localStorage is in the way of jsdom's
        const stored = new Map<string, string>();
        vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) });
        vi.stubGlobal("alert", vi.fn());
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (t: string) => { clip = t; return Promise.resolve(); }, readText: () => Promise.resolve(clip) } });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("copies the selected fields of a dialog to this site and to the clipboard", async () => {
        const form = dialog();
        addCopyMode(form, () => undefined);
        click(".twu-Copy-toggle");
        expect(form.querySelectorAll(".twu-Copy-box").length).toBe(2);
        expect(form.querySelector<HTMLButtonElement>("[data-do=copy]")!.disabled).toBe(true);
        // the control below cannot be used
        expect(form.querySelector("input[name='./jcr:title']")!.hasAttribute("inert")).toBe(true);
        click("[data-do=all]");
        // only the field that has a value
        expect(form.querySelector(".twu-Copy-count")!.textContent).toBe("1 field selected");
        click("[data-do=copy]");
        await settle();
        expect(copies()[0]).toMatchObject({ path: PATH, type: "site/components/teaser", title: "teaser" });
        expect(parseCopy(clip)!.fields).toEqual([{ name: "jcr:title", label: "Title", values: { "jcr:title": { type: "String", value: "Hi <b>" } } }]);
        expect(form.querySelector(".twu-Copy-box, .twu-Copy-bar, [inert]")).toBeNull();
    });

    it("adds them to a new project", async () => {
        const changed = vi.fn();
        serve((p) => p.get("action") === "create" ? { id: "spring", title: "Spring" } : { projects: [] });
        addCopyMode(dialog(), changed);
        click(".twu-Copy-toggle");
        click(".twu-Copy-box");
        click("[data-do=project]");
        await settle();
        document.querySelector<HTMLInputElement>(".twu-Projects-modal [name=title]")!.value = "Spring";
        click(".twu-Projects-modal [data-button='1']");
        await settle();
        const sent = calls[calls.length - 1].params;
        expect(sent.get("title")).toBe("Spring");
        expect(JSON.parse(sent.get("entry")!).fields.length).toBe(1);
        expect(changed).toHaveBeenCalled();
        expect(document.querySelector(".twu-Projects-modal")).toBeNull();
    });

    it("attaches the panel to the open dialog, detaches it, and closes with the dialog", async () => {
        serve(() => ({ projects: [], entries: [] }));
        const form = dialog();
        form.getBoundingClientRect = () => ({ left: 100, right: 500, top: 40, width: 400, height: 300 }) as DOMRect;
        openPanel({ paste: true });
        const panel = () => document.querySelector<HTMLElement>(".twu-Projects-panel")!;
        const beside = () => document.documentElement.classList.contains("twu-Projects-beside");
        expect([panel().style.left, panel().style.top, panel().style.height, beside()]).toEqual(["500px", "40px", "300px", true]);
        click(".twu-Projects-dock");
        expect([panel().classList.contains("is-docked"), panel().style.left]).toEqual([false, ""]);
        expect(document.querySelector<HTMLElement>(".twu-Projects-dock")!.title).toBe("Attach to the dialog");
        // remembered
        closePanel();
        openPanel({ paste: true });
        expect(panel().classList.contains("is-docked")).toBe(false);
        click(".twu-Projects-dock");
        expect(panel().style.left).toBe("500px");
        form.remove();
        targetChanged();
        await settle();
        expect(panel()).toBeNull();
        expect(beside()).toBe(false);
    });

    it("takes only copies from the clipboard", () => {
        expect(parseCopy("hello")).toBeNull();
        expect(parseCopy("{\"touchUiPlus\":\"copy\",\"type\":\"a\",\"path\":\"b\",\"fields\":[]}")).toBeNull();
    });

    it("applies only the chosen changes to a component", async () => {
        const field = (name: string, kind: string) => ({ name, label: name, kind, changes: kind === "same" ? [] : [{ name, before: null, after: { type: "String", value: "<img src=x>" } }] });
        const answer = { items: [{ title: "Teaser", type: "t", source: PATH, target: PATH, page: "/p", pageTitle: "P", status: "ready", targetType: "t", match: "exact", knownType: true, applied: true,
            fields: [field("a", "changed"), field("b", "added"), field("c", "same")] }] };
        const entry = { id: "e1", project: "p", projectTitle: "P", type: "t", title: "Teaser", path: PATH, page: "/p", pageTitle: "Home", origin: "", applied: [], states: null, exists: true,
            fields: [{ name: "a", label: "a", values: { a: { type: "String", value: "<img src=x>" } } }] };
        serve((p) => p.get("entries") ? { entries: [entry] } : p.get("action") ? answer : { projects: [{ id: "p", title: "P" }] });
        document.body.innerHTML = "";
        openPanel({ target: { path: PATH, type: "t", title: "Teaser" } });
        await settle();
        expect(calls.some((c) => c.params.get("type") === "t")).toBe(true);
        expect(document.querySelector(".twu-Projects-panel img")).toBeNull();
        click("[data-copy]");
        await settle();
        expect(clip).toBe("<img src=x>");
        click(".twu-Projects-entry [data-do=apply]");
        await settle();
        expect(document.querySelectorAll(".twu-Projects-modal [data-field]").length).toBe(2);
        click(".twu-Projects-modal [data-field=b]");
        click(".twu-Projects-modal [data-button='1']");
        await settle();
        const sent = calls.filter((c) => c.params.get("action") === "apply")[0].params;
        expect(JSON.parse(sent.get("items")!)).toEqual([{ project: "p", entry: "e1", target: PATH, names: ["a"] }]);
    });
});
