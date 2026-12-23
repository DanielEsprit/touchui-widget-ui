import { baseReference, contextReference, isContextReference, isTransformChain, parseReferences, parseTransforms, transformText } from "@shared/references";
import { clearContexts } from "../src/server";
import { openPicker, showValues } from "../src/contextmenu";

const PAGE_ITEMS = [
    { key: "title", value: "English", label: "Title", type: "text", group: "Page" },
    { key: "lastModified", value: "2026-12-06T23:02:05Z", label: "Last modified", type: "date", group: "Page" },
    { key: "jcr:description", value: "", label: "Description", type: "text", group: "Basic" }
];

/**
 * The context endpoint with a "page" context, transforming like the server does (enough of it):
 * |date[:pattern] gives "fmt[pattern]" (medium when none, a time pattern of no time fails),
 * |upper and |default:text work, anything else cannot apply.
 */
function mockServer(): ReturnType<typeof vi.fn> {
    const value = (ref: string): string | undefined => {
        const r = parseReferences(ref)[0];
        const item = r && PAGE_ITEMS.find((i) => i.key === r.key);
        if (!r || !item) {
            return undefined;
        }
        let v: string | undefined = item.value;
        for (const t of r.transforms) {
            if (v === undefined) {
                break;
            }
            if (t.name === "date") {
                v = v === "" ? "" : t.argument === "HH:mm" ? undefined : "fmt[" + (t.argument === null ? "medium" : t.argument) + "]";
            } else if (t.name === "upper") {
                v = v.toUpperCase();
            } else if (t.name === "default") {
                v = v.trim() ? v : t.argument || "";
            } else {
                v = undefined;
            }
        }
        return v;
    };
    const fetchMock = vi.fn((input: string) => {
        const url = new URL(String(input), "http://localhost");
        let body: unknown;
        if (url.searchParams.get("namespace")) {
            body = {
                namespace: "page", title: "Page properties", source: "/content/site/en", empty: "",
                items: PAGE_ITEMS.map((i) => ({ ...i, reference: contextReference("page", i.key), description: "" }))
            };
        } else if (url.searchParams.getAll("ref").length) {
            const values: Record<string, string> = {};
            url.searchParams.getAll("ref").forEach((r) => {
                const v = value(r);
                if (v !== undefined) {
                    values[r] = v;
                }
            });
            body = { values };
        } else {
            body = {
                contexts: [{ namespace: "page", title: "Page properties", icon: "file", description: "", active: true }],
                transforms: [
                    { name: "date", title: "Date format", argument: "pattern", description: "" },
                    { name: "upper", title: "Upper case", argument: "", description: "" },
                    { name: "default", title: "Default", argument: "text", description: "" }
                ]
            };
        }
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 8; i++) { await tick(); } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("transform notation", () => {
    it("parses and writes chains", () => {
        const [r] = parseReferences("x ${page:lastModified|date:d MMM yyyy, HH:mm|upper} y");
        expect(r.namespace).toBe("page");
        expect(r.key).toBe("lastModified");
        expect(r.base).toBe("${page:lastModified}");
        expect(r.transforms).toEqual([{ name: "date", argument: "d MMM yyyy, HH:mm" }, { name: "upper", argument: null }]);
        expect(transformText(r.transforms)).toBe("|date:d MMM yyyy, HH:mm|upper");
        expect(contextReference("page", "jcr:title", [{ name: "default", argument: "Untitled" }])).toBe("${page:jcr:title|default:Untitled}");
        expect(baseReference("${page:title|upper}")).toBe("${page:title}");
        expect(isContextReference("${page:title|upper|truncate:10}")).toBe(true);
        expect(isContextReference("${page:title|Upper}")).toBe(false);
        expect(isContextReference("${page:a b}")).toBe(false);
        expect(isTransformChain("")).toBe(true);
        expect(isTransformChain("|date:d MMM yyyy|upper")).toBe(true);
        expect(isTransformChain("date")).toBe(false);
        expect(isTransformChain("|date:a{b}")).toBe(false);
        expect(parseTransforms("|prefix: – |suffix:!")).toEqual([{ name: "prefix", argument: " – " }, { name: "suffix", argument: "!" }]);
    });
});

describe("formatting a value from the picker", () => {
    beforeEach(() => clearContexts());
    afterEach(() => {
        document.body.innerHTML = "";
        vi.unstubAllGlobals();
    });

    function dialog(value = ""): HTMLInputElement {
        document.body.innerHTML = "<form class='cq-dialog' action='/content/site/en/_jcr_content/root/title'>" +
            "<input type='text' name='./text' value='" + value + "'></form>";
        return document.querySelector<HTMLInputElement>("input")!;
    }

    function option(label: string): HTMLElement {
        return Array.from(document.querySelectorAll<HTMLElement>(".twu-Ctx-option")).find((o) => o.querySelector(".twu-Ctx-label")!.textContent === label)!;
    }

    it("offers date formats for a date, shown as the value formatted, then transforms", async () => {
        mockServer();
        const field = dialog("");
        openPicker(field, 0, 0, "page");
        await settle();
        option("Last modified").click();
        await settle();
        const panel = document.querySelector<HTMLElement>(".twu-Ctx-fxPanel")!;
        expect(panel).not.toBeNull();
        expect(document.querySelector<HTMLElement>(".twu-Ctx-listView")!.hidden).toBe(true);
        const dates = Array.from(panel.querySelectorAll<HTMLElement>(".twu-Ctx-fxDate"));
        const byFormat = (f: string) => dates.find((d) => d.querySelector("code")!.textContent === f)!;
        expect(byFormat("d MMM yyyy").querySelector(".twu-Ctx-fxSample")!.textContent).toBe("fmt[d MMM yyyy]");
        expect(byFormat("HH:mm").hidden).toBe(true); // this value cannot take it
        expect(byFormat("no format").querySelector(".twu-Ctx-fxSample")!.textContent).toBe("2026-12-06T23:02:05Z");

        byFormat("d MMM yyyy").click();
        const chain = panel.querySelector<HTMLInputElement>(".twu-Ctx-fxChain")!;
        expect(chain.value).toBe("|date:d MMM yyyy");
        expect(byFormat("d MMM yyyy").classList.contains("is-active")).toBe(true);
        await wait(200);
        await settle();
        expect(panel.querySelector(".twu-Ctx-fxRef")!.textContent).toBe("${page:lastModified|date:d MMM yyyy}");
        expect(panel.querySelector(".twu-Ctx-fxResult")!.textContent).toBe("fmt[d MMM yyyy]");

        // a transform after the date; the server's list, without date (above)
        const chips = Array.from(panel.querySelectorAll<HTMLElement>(".twu-Ctx-fxChip")).map((c) => c.textContent);
        expect(chips).toEqual(["Upper case", "Default…"]);
        panel.querySelector<HTMLElement>(".twu-Ctx-fxChip[data-name='upper']")!.click();
        expect(chain.value).toBe("|date:d MMM yyyy|upper");
        // a pattern of your own replaces the date step, keeps the rest
        const pattern = panel.querySelector<HTMLInputElement>(".twu-Ctx-fxPattern")!;
        pattern.value = "yyyy";
        pattern.dispatchEvent(new Event("input"));
        expect(chain.value).toBe("|date:yyyy|upper");
        await wait(200);
        await settle();
        expect(panel.querySelector(".twu-Ctx-fxResult")!.textContent).toBe("FMT[YYYY]");

        // a chain that is not one
        chain.value = "|date:yyyy|";
        chain.dispatchEvent(new Event("input"));
        expect(chain.classList.contains("is-invalid")).toBe(true);
        expect(panel.querySelector<HTMLButtonElement>(".twu-Ctx-fxInsert")!.disabled).toBe(true);
        chain.value = "|date:yyyy|upper";
        chain.dispatchEvent(new Event("input"));

        panel.querySelector<HTMLElement>(".twu-Ctx-fxInsert")!.click();
        expect(field.value).toBe("${page:lastModified|date:yyyy|upper}");
        expect(document.querySelector(".twu-Ctx-picker")).toBeNull();
    });

    it("inserts other values directly, or through ƒx; back returns to the list", async () => {
        mockServer();
        const field = dialog("");
        openPicker(field, 0, 0, "page");
        await settle();
        option("Description").querySelector<HTMLElement>(".twu-Ctx-fx")!.click();
        await settle();
        const panel = document.querySelector<HTMLElement>(".twu-Ctx-fxPanel")!;
        expect(panel.querySelector(".twu-Ctx-fxDates")).toBeNull(); // not a date
        panel.querySelector<HTMLElement>(".twu-Ctx-fxChip[data-name='default']")!.click();
        const chain = panel.querySelector<HTMLInputElement>(".twu-Ctx-fxChain")!;
        expect(chain.value).toBe("|default:");
        expect(document.activeElement).toBe(chain);
        chain.value += "No description";
        chain.dispatchEvent(new Event("input"));
        await wait(200);
        await settle();
        expect(panel.querySelector(".twu-Ctx-fxResult")!.textContent).toBe("No description");

        panel.querySelector<HTMLElement>(".twu-Ctx-back")!.click();
        expect(document.querySelector(".twu-Ctx-fxPanel")).toBeNull();
        expect(document.querySelector<HTMLElement>(".twu-Ctx-listView")!.hidden).toBe(false);
        option("Title").click();
        expect(field.value).toBe("${page:title}");
    });

    it("shows a transformed value over the field, and edits its transforms from the link", async () => {
        mockServer();
        const field = dialog("Updated ${page:lastModified|date:d MMM yyyy} by ${page:title|upper}");
        showValues(field);
        await settle();
        const overlay = document.querySelector<HTMLElement>(".twu-Ctx-overlayText")!;
        expect(overlay.textContent!.replace(/\u200b/g, "")).toBe("Updated fmt[d MMM yyyy] by ENGLISH");

        document.querySelectorAll<HTMLElement>("a.twu-Ctx-token")[0].click();
        await settle();
        const current = document.querySelector<HTMLElement>(".twu-Ctx-option.is-current")!;
        expect(current.querySelector(".twu-Ctx-label")!.textContent).toBe("Last modified");
        current.click();
        await settle();
        const panel = document.querySelector<HTMLElement>(".twu-Ctx-fxPanel")!;
        expect(panel.querySelector<HTMLInputElement>(".twu-Ctx-fxChain")!.value).toBe("|date:d MMM yyyy");
        panel.querySelectorAll<HTMLElement>(".twu-Ctx-fxDate")[2].click(); // long
        panel.querySelector<HTMLElement>(".twu-Ctx-fxInsert")!.click();
        expect(field.value).toBe("Updated ${page:lastModified|date:long} by ${page:title|upper}");
    });
});
