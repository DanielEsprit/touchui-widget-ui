const entry = (id: string, page: string, value: string) => ({
    id, project: "spring", projectTitle: "Spring", type: "site/teaser", title: "Teaser", path: page + "/jcr:content/root/teaser", page, pageTitle: page.split("/").pop(), origin: "",
    modified: null, modifiedBy: "admin", applied: [], exists: true, states: { "jcr:title": "changed" },
    fields: [{ name: "jcr:title", label: "Title", values: { "jcr:title": { type: "String", value } } }]
});
const INFO = { id: "spring", title: "Spring <i>", description: "", modified: null, modifiedBy: "admin", components: 2, pages: 2 };
const PROJECT = { ...INFO, entries: [entry("e1", "/content/a/en/home", "Hello"), entry("e2", "/content/a/en/about", "Bye")], deployments: [
    { id: "d1", at: "2026-01-02T10:00:00.000Z", by: "eve", components: 1, fields: 2, pages: ["/content/a/en/home"] },
    { at: "2026-01-01T10:00:00.000Z", by: "eve", components: 1, fields: 1, pages: [] }
] };
const change = (before: string, after: string) => [{ name: "x", before: { type: "String", value: before }, after: { type: "String", value: after } }];
const BACKUP = [{ component: "c0", title: "Teaser", type: "t", target: "/p/jcr:content/t", page: "/p", pageTitle: "", status: "ready", targetType: "t", match: "exact", knownType: true, fields: [
    { name: "a", label: "A", kind: "changed", since: false, changes: change("New", "Old"), replaced: change("Old", "New") },
    { name: "b", label: "B", kind: "changed", since: true, changes: change("Edited", "Old B"), replaced: change("Old B", "New B") }] }];
const settle = async () => { for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 0)); } };

describe("the content projects console", () => {
    const posts: URLSearchParams[] = [];

    beforeAll(async () => {
        vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
            const params = new URLSearchParams(init?.body ? Array.from(init.body as FormData) as [string, string][] : []);
            if (init?.body) {
                posts.push(params);
            }
            const items = () => JSON.parse(params.get("items")!).map((i: any) => ({ title: "Teaser", type: "t", target: i.target, page: "/p", pageTitle: "", status: "ready", targetType: "t", match: "exact", knownType: true, applied: true,
                fields: [{ name: "jcr:title", label: "Title", kind: "changed", changes: [{ name: "jcr:title", before: { type: "String", value: "Old" }, after: { type: "String", value: "Hello" } }] }] }));
            const body = url.indexOf("csrf") > 0 ? { token: "t" } : init?.body ? params.get("action") === "import" ? PROJECT : { items: params.get("action") === "rollback" ? [{ ...BACKUP[0], applied: true }] : items() } : url.indexOf("download=") > 0 ? { touchUiPlus: "content-project", version: 1, id: "spring", title: "Spring <i>", description: "", entries: PROJECT.entries } : url.indexOf("deployment=") > 0 ? { items: BACKUP } : url.indexOf("project=") > 0 ? PROJECT : url.indexOf("entries=") > 0 ? { entries: PROJECT.entries } : { projects: [INFO] };
            return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
        }));
        document.body.innerHTML = "<button id='twu-projects-paste'></button><div id='twu-projects-app'></div>";
        window.location.hash = "#spring";
        await import("../src/console");
        await settle();
    });
    afterAll(() => vi.unstubAllGlobals());

    const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;

    it("opens the project in the address and lists its components and pages", () => {
        expect($(".twu-Console-title").innerHTML).toBe("Spring &lt;i&gt;");
        expect(document.querySelectorAll(".twu-Projects-item").length).toBe(2);
        $("[data-view=pages]").click();
        expect(Array.from(document.querySelectorAll(".twu-Projects-page h3")).map((h) => h.firstChild!.textContent!.trim())).toEqual(["home", "about"]);
        $("[data-view=components]").click();
    });

    it("searches values, properties and pages", () => {
        const search = $("[name=q]") as HTMLInputElement;
        const hits = (q: string) => {
            search.value = q;
            search.dispatchEvent(new Event("input"));
            return document.querySelectorAll(".twu-Projects-item").length;
        };
        expect([hits("hello"), hits("jcr:title"), hits("about teaser"), hits("zzz"), hits("")]).toEqual([1, 2, 1, 0, 2]);
    });

    it("compares with other pages and applies what is chosen", async () => {
        $("[data-do=deploy]").click();
        await settle();
        expect(($("[name=from]") as HTMLInputElement).value).toBe("/content/a/en");
        const to = $("[name=to]") as HTMLInputElement;
        to.value = "/content/b/fr/";
        to.dispatchEvent(new Event("change", { bubbles: true }));
        await settle();
        const last = posts[posts.length - 1];
        expect(JSON.parse(last.get("items")!)[0].target).toBe("/content/b/fr/home/jcr:content/root/teaser");
        expect(last.get("linksTo")).toBe("/content/b/fr");
        $("[data-item='1'] [data-all]").click();
        $("[data-do=apply]").click();
        $(".twu-Projects-modal [data-button='1']").click();
        await settle();
        const sent = posts.filter((p) => p.get("action") === "apply")[0];
        expect(JSON.parse(sent.get("items")!)).toEqual([{ project: "spring", entry: "e1", target: "/content/b/fr/home/jcr:content/root/teaser", names: ["jcr:title"] }]);
        expect(sent.get("versions")).toBe("true");
        expect($("[data-view=deployments]").getAttribute("aria-selected")).toBe("true");
    });

    it("shows what a deployment replaced and rolls it back, but not what was changed since", async () => {
        const rows = document.querySelectorAll<HTMLElement>("[data-deployment]");
        expect(rows.length).toBe(2);
        expect(rows[1].querySelector("button")).toBeNull();
        $("[data-do=backup]").click();
        await settle();
        expect(Array.from(document.querySelectorAll(".twu-Projects-backup .is-before, .twu-Projects-backup .is-after")).map((c) => c.textContent)).toEqual(["Old", "New", "Old B", "New B"]);
        $("[data-do=backup]").click();
        await settle();
        expect($(".twu-Projects-backup")).toBeNull();
        $("[data-do=rollback]").click();
        await settle();
        expect(Array.from(document.querySelectorAll<HTMLInputElement>("[data-field]")).map((b) => b.checked)).toEqual([true, false]);
        $("[data-do=apply]").click();
        $(".twu-Projects-modal [data-button='1']").click();
        await settle();
        const sent = posts.filter((p) => p.get("action") === "rollback")[0];
        expect([sent.get("deployment"), JSON.parse(sent.get("items")!)]).toEqual(["d1", [{ component: "c0", names: ["a"] }]]);
        expect(document.querySelectorAll("[data-deployment]").length).toBe(2);
    });

    it("copies a project and pastes it", async () => {
        let board = "";
        const clipboard = { writeText: async (t: string) => { board = t; }, readText: async () => board };
        Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
        $("[data-do=copy]").click();
        await settle();
        expect(JSON.parse(board).entries.length).toBe(2);
        $("#twu-projects-paste").click();
        await settle();
        const last = () => Array.from(document.querySelectorAll<HTMLElement>(".twu-Projects-modal")).pop()!;
        expect(last().textContent).toContain("2 components of 2 pages");
        // it is here already
        (last().querySelector("[name=mode]") as HTMLSelectElement).value = "copy";
        last().querySelector<HTMLElement>("[data-button='1']")!.click();
        await settle();
        const sent = posts.filter((p) => p.get("action") === "import");
        expect([sent.length, sent[0].get("json"), sent[0].get("mode")]).toEqual([1, board, "copy"]);
        expect(last()).toBeUndefined();

        // something else on the clipboard: asked for, and refused when it is no project
        board = "hello";
        $("#twu-projects-paste").click();
        await settle();
        last().querySelector("textarea")!.value = JSON.stringify({ touchUiPlus: "copy" });
        last().querySelector<HTMLElement>("[data-button='1']")!.click();
        await settle();
        expect(last().querySelector("textarea")).not.toBeNull();
        expect(posts.filter((p) => p.get("action") === "import").length).toBe(1);
        last().querySelector<HTMLElement>("[data-button='0']")!.click();
    });
});
