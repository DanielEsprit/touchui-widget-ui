import { DEFAULT_SETTINGS, resolveReferences, themeCss, withDefaults } from "../src/core/settings";
import { clearTokens, isReference, pagePath, reference, referencesIn, resolveText, toPixels } from "../src/core/tokens";
import { contextReference, isContextReference, parseReferences, replaceReferences } from "../src/core/references";
import { clearContexts } from "../src/core/contexts";
import { contentPathOf, installContextMenu, openPicker, registerContext, showValues, textControl } from "../src/features/contextmenu";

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
        if (url.pathname.indexOf("/bin/touch-widget-ui/context") !== 0) {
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

const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 6; i++) { await tick(); } };

describe("design token references", () => {
    it("recognises, lists and resolves references", () => {
        expect(reference("forms.title.padding")).toBe("${design:token.forms.title.padding}");
        expect(isReference(" ${design:token.a.b} ")).toBe(true);
        expect(isReference("x ${design:token.a.b}")).toBe(false);
        expect(isReference("${design:token.}")).toBe(false);
        expect(referencesIn("a ${design:token.a.b} b ${design:token.c}")).toEqual(["a.b", "c"]);
        expect(resolveText("pad ${design:token.a} ${design:token.missing}", { a: "4px" })).toBe("pad 4px ${design:token.missing}");
    });

    it("reads sizes and the page being edited", () => {
        expect(toPixels("12px")).toBe(12);
        expect(toPixels("0.75rem")).toBe(12);
        expect(toPixels("12")).toBe(12);
        expect(toPixels("12%")).toBeNull();
        expect(pagePath({ pathname: "/editor.html/content/site/en/page.html" })).toBe("/content/site/en/page");
        expect(pagePath({ pathname: "/apps/touch-widget-ui/content/config.html" })).toBeNull();
    });

    it("keeps references in the console and resolves them for the preview", () => {
        const ref = "${design:token.color.brand.primary}";
        // the editor gets values: a reference that reached it unresolved falls back to the default
        expect(withDefaults({ accent: ref }).accent).toBe(DEFAULT_SETTINGS.accent);
        const kept = withDefaults({ accent: ref, gap: "${design:token.forms.title.padding}" as any, cardPadding: "20px" as any }, true);
        expect(kept.accent).toBe(ref);
        expect(kept.gap).toBe("${design:token.forms.title.padding}");
        expect(kept.cardPadding).toBe(20);
        const resolved = resolveReferences(kept, { [ref]: "#1d4ed8", "${design:token.forms.title.padding}": "16px" });
        expect(resolved.accent).toBe("#1d4ed8");
        expect(resolved.gap).toBe(16);
        expect(themeCss(resolved)).toContain("--twu-accent: #1d4ed8;");
        // an unknown token: the default
        expect(resolveReferences(withDefaults({ accent: "${design:token.nope}" }, true), {}).accent).toBe(DEFAULT_SETTINGS.accent);
    });
});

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

describe("insert value from context", () => {
    beforeEach(() => {
        clearTokens();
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
        expect(String(fetchMock.mock.calls[0][0])).toContain("/bin/touch-widget-ui/context.json?path=%2Fcontent%2Fsite%2Fen");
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
        expect(overlay.textContent).toBe("pad: 16px");
    });

    it("shows a reference typed into a field as the token's value once the field is left", async () => {
        mockTokens();
        installContextMenu();
        const field = dialog("");
        field.focus();
        field.value = "gap ${design:token.forms.title.padding}";
        field.dispatchEvent(new Event("input", { bubbles: true }));
        await settle();
        expect(document.querySelector(".twu-Ctx-overlay:not([hidden])")).toBeNull(); // still editing
        field.blur();
        await settle();
        const overlay = document.querySelector<HTMLElement>(".twu-Ctx-overlay")!;
        expect(overlay.hidden).toBe(false);
        expect(overlay.textContent).toBe("gap 16px");
        field.focus();
        expect(overlay.hidden).toBe(true);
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
        expect(chip.querySelector(".twu-Ctx-overlayText")!.textContent).toBe("pad 16px in #1d4ed8 / ${design:token.nope}");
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

        // editing: clicking the text (not a token) gives the field the focus, showing the references
        chip.querySelector(".twu-Ctx-overlayText")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(field);
        expect(chip.hidden).toBe(true);
        field.blur();
        await settle();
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
        expect(document.querySelector(".twu-Ctx-overlayText")!.textContent).toBe("Hello! 16px");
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
