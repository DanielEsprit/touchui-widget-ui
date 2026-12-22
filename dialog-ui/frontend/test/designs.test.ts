import { vi } from "vitest";

interface Stored { id: string; title: string; usedBy: { path: string; title: string }[]; settings: Record<string, unknown> }

/** The Dialog Designs console (src/config/app.ts starts when it is imported) against a small server. */
async function start(stored: Stored[], search = ""): Promise<HTMLElement> {
    vi.resetModules();
    history.replaceState(null, "", "/console.html" + search);
    document.head.innerHTML = "";
    document.body.innerHTML = "<button id='twu-config-create'></button><div id='twu-config-app'></div>";
    vi.stubGlobal("ResizeObserver", class { observe() { /* no layout in jsdom */ } });
    const view = (d: Stored) => ({ id: d.id, title: d.title, modified: null, modifiedBy: "", usedBy: d.usedBy });
    vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        const body = new URLSearchParams(String((init && init.body) || ""));
        const find = (id: string | null) => stored.find((d) => d.id === id)!;
        let json: unknown = {};
        if (url.pathname.endsWith("/designs.json")) {
            if (body.get("action") === "delete") {
                stored.splice(stored.indexOf(find(body.get("design"))), 1);
            }
            json = { designs: stored.map(view) };
        } else if (url.pathname.endsWith("/config.json")) {
            const d = find(url.searchParams.get("design"));
            json = d ? { design: view(d), settings: d.settings, editor: {} } : { settings: {}, editor: {} };
        } else if (url.pathname.endsWith("/components.json")) {
            json = { components: [], groups: [] };
        } else if (url.pathname.endsWith("/site.json")) {
            json = { containers: [] };
        }
        return { ok: true, status: 200, json: async () => json, text: async () => "" };
    }));
    await import("../src/index"); // the console runs next to the main bundle
    await import("../src/config/app");
    const root = document.getElementById("twu-config-app")!;
    await vi.waitFor(() => expect(root.querySelector(".twu-Console-blank, .twu-Config-form")).not.toBeNull());
    return root;
}

const designs = (): Stored[] => [
    { id: "brand", title: "<b>Brand</b>", usedBy: [{ path: "/conf/a", title: "Site A" }], settings: { accent: "#ff0000" } },
    { id: "plain", title: "Plain", usedBy: [], settings: {} }
];
const texts = (root: HTMLElement, selector: string) => Array.from(root.querySelectorAll(selector)).map((e) => e.textContent);
const accent = (root: HTMLElement) => root.querySelector<HTMLInputElement>("input[data-key='accent']")!;

describe("dialog designs console", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        delete (window as any).TouchWidgetUI;
        document.body.innerHTML = "";
        history.replaceState(null, "", "/");
    });

    it("is blank until a design is created", async () => {
        const root = await start([]);
        expect(root.querySelector(".twu-Console-side")!.textContent).toContain("No dialog designs yet.");
        expect(root.querySelector(".twu-Console-blankAdd")).not.toBeNull();
        expect(root.querySelector(".twu-Console-item, .twu-Config-form")).toBeNull();
    });

    it("lists the designs in the side panel, escaped, and opens the first", async () => {
        const root = await start(designs());
        expect(texts(root, ".twu-Console-itemTitle")).toEqual(["<b>Brand</b>", "Plain"]);
        expect(texts(root, ".twu-Console-itemNote")).toEqual(["brand · used by 1 site", "plain · not used yet"]);
        expect(root.querySelector(".twu-Console-title")!.textContent).toBe("<b>Brand</b>");
        expect(accent(root).value).toBe("#ff0000");
    });

    it("opens the design in the address, and another one from the side panel", async () => {
        const root = await start(designs(), "?design=plain");
        expect(root.querySelector("[aria-current] .twu-Console-itemTitle")!.textContent).toBe("Plain");
        root.querySelector<HTMLElement>("[data-item='brand']")!.click();
        await vi.waitFor(() => expect(root.querySelector(".twu-Console-title")!.textContent).toBe("<b>Brand</b>"));
        expect(location.search).toBe("?design=brand");
        expect(texts(root, "[aria-current] .twu-Console-itemTitle")).toEqual(["<b>Brand</b>"]);
    });

    it("asks before leaving unsaved changes", async () => {
        const root = await start(designs());
        const input = accent(root);
        input.value = "#00ff00";
        input.dispatchEvent(new Event("input"));
        expect(root.querySelector<HTMLElement>(".twu-Console-dirty")!.hidden).toBe(false);
        const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
        root.querySelector<HTMLElement>("[data-item='plain']")!.click();
        expect(ask).toHaveBeenCalledTimes(1);
        await new Promise((r) => setTimeout(r, 20));
        expect(root.querySelector(".twu-Console-title")!.textContent).toBe("<b>Brand</b>");
        expect(accent(root).value).toBe("#00ff00");
    });

    it("opens the next design after deleting one, and is blank after the last", async () => {
        const root = await start(designs());
        vi.spyOn(window, "confirm").mockReturnValue(true);
        root.querySelector<HTMLElement>("[data-action='delete']")!.click();
        await vi.waitFor(() => expect(root.querySelector(".twu-Console-title")!.textContent).toBe("Plain"));
        root.querySelector<HTMLElement>("[data-action='delete']")!.click();
        await vi.waitFor(() => expect(root.querySelector(".twu-Console-blank")).not.toBeNull());
        expect(location.search).toBe("");
    });
});
