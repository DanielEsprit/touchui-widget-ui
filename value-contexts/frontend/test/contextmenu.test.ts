import { contextReference, isContextReference, parseReferences, replaceReferences } from "@shared/references";
import { isColorValue, pagePath, toPixels } from "@shared/values";
import { clearContexts } from "../src/server";
import { contentPathOf, installContextMenu, openPicker, registerContext, showValues, textControl } from "../src/contextmenu";

const TOKENS = {
    conf: "/conf/site",
    library: "brand",
    libraryTitle: "Brand",
    requestedVersion: "latest",
    version: { name: "v2", title: "", number: 2 },
    items: [
        { path: "color.brand.primary", type: "color", value: "#1d4ed8", raw: "#1d4ed8", alias: null, description: "Main", reference: "${design:token.color.brand.primary}" },
        { path: "forms.title.padding", type: "dimension", value: "16px", raw: "16px", alias: null, description: "", reference: "${design:token.forms.title.padding}" },
        { path: "text.blank", type: "string", value: "", raw: "", alias: null, description: "", reference: "${design:token.text.blank}" }
    ]
};

/** The context endpoint as the core bundle answers it: the design context with TOKENS. */
function mockTokens(): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn((input: string) => {
        const url = new URL(String(input), "http://localhost");
        let body: unknown;
        if (url.pathname.indexOf("/bin/twu-value-contexts/context") !== 0) {
            body = TOKENS;
        } else if (url.searchParams.get("namespace")) {
            body = {
                namespace: "design", title: "Design tokens", source: "Brand v2 · latest", empty: "No library.",
                items: TOKENS.items.map((t) => ({ key: "token." + t.path, reference: t.reference, value: t.value, label: t.path,
                    type: t.type, description: t.description, group: t.path.split(".")[0] }))
            };
        } else if (url.searchParams.getAll("ref").length) {
            const values: Record<string, string> = {};
            url.searchParams.getAll("ref").forEach((r) => {
                const t = TOKENS.items.find((i) => i.reference === r);
                if (t) {
                    values[r] = t.value;
                }
            });
            body = { values };
        } else {
            body = { contexts: [{ namespace: "design", title: "Design tokens", icon: "colorPalette", description: "", active: true }] };
        }
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

/** What an element shows (without the caret placeholders beside tokens). */
const shown = (el: Element | null) => (el!.textContent || "").replace(/\u200b/g, "");
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 6; i++) { await tick(); } };

describe("value context references", () => {
    it("are ${namespace:key}, for any namespace", () => {
        expect(contextReference("page", "title")).toBe("${page:title}");
        expect(isContextReference(" ${page:title} ")).toBe(true);
        expect(isContextReference("${Page:title}")).toBe(false);
        expect(isContextReference("${page:}")).toBe(false);
        expect(parseReferences("a ${page:title} b ${design:token.a.b}").map((r) => [r.namespace, r.key, r.index])).toEqual([["page", "title", 2], ["design", "token.a.b", 18]]);
        expect(replaceReferences("${page:title} / ${page:nope}", { "${page:title}": "Home" })).toBe("Home / ${page:nope}");
    });
});

describe("values and pages", () => {
    it("reads sizes, colours and the page being edited", () => {
        expect(toPixels("12px")).toBe(12);
        expect(toPixels("0.75rem")).toBe(12);
        expect(toPixels("12")).toBe(12);
        expect(toPixels("12%")).toBeNull();
        expect(isColorValue("#1d4ed8")).toBe(true);
        expect(isColorValue("16px")).toBe(false);
        expect(pagePath({ pathname: "/editor.html/content/site/en/page.html" })).toBe("/content/site/en/page");
        expect(pagePath({ pathname: "/apps/touch-ui-plus/dialog-ui/content/console.html" })).toBeNull();
    });
});

describe("insert value from context", () => {
    beforeEach(() => {
        clearContexts();
    });
    afterEach(() => {
        document.body.innerHTML = "";
        vi.unstubAllGlobals();
    });

    function dialog(value = ""): HTMLInputElement {
        document.body.innerHTML = "<form class='cq-dialog' action='/content/site/en/_jcr_content/root/title'>" +
            "<input type='text' name='./id' value='" + value + "'><input type='number' name='./n'><input type='text' name='./ro' readonly></form>" +
            "<input type='text' id='outside'>";
        return document.querySelector<HTMLInputElement>("input[name='./id']")!;
    }

    it("only offers text fields in dialogs or opted-in areas", () => {
        const field = dialog();
        expect(textControl(field)).toBe(field);
        expect(textControl(document.querySelector("input[name='./n']"))).toBeNull();
        expect(textControl(document.querySelector("input[name='./ro']"))).toBeNull();
        expect(textControl(document.getElementById("outside"))).toBeNull();
        document.body.setAttribute("data-twu-tokens", "/conf/site");
        expect(textControl(document.getElementById("outside"))).not.toBeNull();
        expect(contentPathOf(document.getElementById("outside")!)).toBe("/conf/site");
        document.body.removeAttribute("data-twu-tokens");
        expect(contentPathOf(field)).toBe("/content/site/en");
    });

    it("lists the site's tokens, filters them and inserts the chosen reference at the caret", async () => {
        const fetchMock = mockTokens();
        const field = dialog("pad: ");
        field.setSelectionRange(5, 5);
        const changes: string[] = [];
        field.addEventListener("change", () => changes.push(field.value));
        openPicker(field, 10, 10);
        await settle();
        expect(String(fetchMock.mock.calls[0][0])).toContain("/bin/twu-value-contexts/context.json?path=%2Fcontent%2Fsite%2Fen");
        expect(fetchMock.mock.calls.map((c: any[]) => String(c[0])).some((u: string) => u.indexOf("namespace=design&path=%2Fcontent%2Fsite%2Fen") > 0)).toBe(true);
        const picker = document.querySelector<HTMLElement>(".twu-Ctx-picker")!;
        expect(picker.querySelector(".twu-Ctx-source")!.textContent).toContain("Brand v2");
        expect(picker.querySelectorAll(".twu-Ctx-option").length).toBe(3);
        const filter = picker.querySelector<HTMLInputElement>(".twu-Ctx-filter")!;
        filter.value = "padding";
        filter.dispatchEvent(new Event("input"));
        expect(picker.querySelectorAll(".twu-Ctx-option").length).toBe(1);
        filter.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
        expect(field.value).toBe("pad: ${design:token.forms.title.padding}");
        expect(changes).toEqual(["pad: ${design:token.forms.title.padding}"]);
        expect(document.querySelector(".twu-Ctx-picker")).toBeNull();
        // shown as the token's value straight away, not as the raw reference
        expect(document.activeElement).not.toBe(field);
        await settle();
        const overlay = document.querySelector<HTMLElement>(".twu-Ctx-overlay")!;
        expect(overlay.hidden).toBe(false);
        expect(shown(overlay)).toBe("pad: 16px");
        // the caret is after the new token, to go on typing
        expect(document.activeElement).toBe(overlay.querySelector(".twu-Ctx-overlayText"));
    });

    it("shows a reference typed into a field as the token's value straight away, and keeps it", async () => {
        mockTokens();
        installContextMenu();
        const field = dialog("");
        field.focus();
        field.value = "gap ${design:token.forms.title.padding}";
        field.dispatchEvent(new Event("input", { bubbles: true }));
        await settle();
        const overlay = document.querySelector<HTMLElement>(".twu-Ctx-overlay")!;
        expect(overlay.hidden).toBe(false);
        expect(shown(overlay)).toBe("gap 16px");
        const editor = overlay.querySelector<HTMLElement>(".twu-Ctx-overlayText")!;
        expect(document.activeElement).toBe(editor);
        editor.blur();
        await settle();
        expect(shown(overlay)).toBe("gap 16px");
        field.focus();
        expect(overlay.hidden).toBe(false);
        expect(document.activeElement).toBe(editor);
    });

    it("replaces a field that holds a single reference", async () => {
        mockTokens();
        const field = dialog("${design:token.color.brand.primary}");
        field.setSelectionRange(0, 0);
        openPicker(field, 0, 0);
        await settle();
        document.querySelector<HTMLElement>(".twu-Ctx-option[data-n='1']")!.click();
        expect(field.value).toBe("${design:token.forms.title.padding}");
    });

    it("shows the values of the references over the field, as links to the tokens", async () => {
        mockTokens();
        const field = dialog("pad ${design:token.forms.title.padding} in ${design:token.color.brand.primary} / ${design:token.nope}");
        showValues(field);
        await settle();
        const chip = document.querySelector<HTMLElement>(".twu-Ctx-overlay")!;
        expect(chip.previousElementSibling).toBe(field); // laid over the field, not under it
        expect(chip.hidden).toBe(false);
        expect(shown(chip.querySelector(".twu-Ctx-overlayText"))).toBe("pad 16px in #1d4ed8 / ${design:token.nope}");
        const links = chip.querySelectorAll<HTMLElement>("a.twu-Ctx-token");
        expect(links.length).toBe(3);
        expect(links[1].getAttribute("data-ref")).toBe("${design:token.color.brand.primary}");
        expect(links[1].querySelector(".twu-Ctx-swatch")).not.toBeNull();
        expect(links[2].classList.contains("is-missing")).toBe(true);
        expect(chip.classList.contains("has-missing")).toBe(true);

        // hover: the reference
        links[0].dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        expect(document.querySelector(".twu-Ctx-tip code")!.textContent).toBe("${design:token.forms.title.padding}");
        links[0].dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
        expect(document.querySelector(".twu-Ctx-tip")).toBeNull();

        // editing: clicking beside the text focuses it, with the values still shown
        chip.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(chip.querySelector(".twu-Ctx-overlayText"));
        expect(chip.hidden).toBe(false);

        // click: the picker, at that token; the choice replaces that reference only
        chip.querySelectorAll<HTMLElement>("a.twu-Ctx-token")[1].click();
        await settle();
        const current = document.querySelector<HTMLElement>(".twu-Ctx-option.is-current")!;
        expect(current.textContent).toContain("color.brand.primary");
        expect(current.classList.contains("is-active")).toBe(true);
        document.querySelector<HTMLElement>(".twu-Ctx-option[data-n='1']")!.click();
        expect(field.value).toBe("pad ${design:token.forms.title.padding} in ${design:token.forms.title.padding} / ${design:token.nope}");
    });

    it("takes contexts registered in the browser next to the server's", async () => {
        mockTokens();
        registerContext({
            id: "demo",
            title: "Demo values",
            icon: "brackets",
            load: () => Promise.resolve({ source: "From the browser", empty: "None", items: [{ insert: "${demo:hello}", label: "hello", value: "Hello!" }] }),
            resolve: (_path, refs) => Promise.resolve<Record<string, string>>(refs.indexOf("${demo:hello}") >= 0 ? { "${demo:hello}": "Hello!" } : {})
        });
        const field = dialog("");
        openPicker(field, 0, 0, "demo");
        await settle();
        const tabs = Array.from(document.querySelectorAll<HTMLElement>(".twu-Ctx-context")).map((b) => b.textContent);
        expect(tabs).toEqual(["Design tokens", "Demo values"]);
        expect(document.querySelector(".twu-Ctx-source")!.textContent).toBe("From the browser");
        document.querySelector<HTMLElement>(".twu-Ctx-option[data-n='0']")!.click();
        expect(field.value).toBe("${demo:hello}");
        field.value = "${demo:hello} ${design:token.forms.title.padding}";
        showValues(field);
        await settle();
        expect(shown(document.querySelector(".twu-Ctx-overlayText"))).toBe("Hello! 16px");
    });

    it("shows an empty value as a placeholder, in the field and in the list", async () => {
        mockTokens();
        const field = dialog("desc: ${design:token.text.blank}.");
        showValues(field);
        await settle();
        const link = document.querySelector<HTMLElement>("a.twu-Ctx-token")!;
        expect(link.classList.contains("is-empty")).toBe(true);
        expect(link.classList.contains("is-missing")).toBe(false);
        expect(link.querySelector(".twu-Ctx-emptyValue")!.textContent).toBe("empty");
        expect(link.getAttribute("aria-label")).toContain("Empty value for ${design:token.text.blank}");
        link.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        expect(document.querySelector(".twu-Ctx-tip")!.textContent).toContain("The value is empty");
        link.click();
        await settle();
        const current = document.querySelector<HTMLElement>(".twu-Ctx-option.is-current")!;
        expect(current.querySelector(".twu-Ctx-value .twu-Ctx-emptyValue")).not.toBeNull();
    });
});
