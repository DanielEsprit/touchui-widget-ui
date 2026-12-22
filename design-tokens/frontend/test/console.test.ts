const LIBRARY = {
    id: "brand", title: "Brand", description: "", latest: "v1",
    versions: [{ name: "v1", number: 1, title: "", description: "", source: "import", basedOn: null, tokenCount: 1,
        created: null, createdBy: "admin", modified: null, modifiedBy: "" }]
};
const ITEM = { path: "color.brand", type: "color", value: "#1d4ed8", raw: "#1d4ed8", alias: null, description: "",
    reference: "${design:token.color.brand}" };

describe("design tokens console", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("starts on its own and shows the libraries and a version's tokens", async () => {
        const calls: string[] = [];
        vi.stubGlobal("fetch", vi.fn((input: string) => {
            const url = String(input);
            calls.push(url);
            const body = url.indexOf("library=") > 0
                ? { library: LIBRARY, version: LIBRARY.versions[0], tokens: { color: { brand: { $type: "color", $value: "#1d4ed8" } } }, items: [ITEM] }
                : { root: "/conf/touch-widget-ui/design-tokens", libraries: [LIBRARY] };
            return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
        }));
        document.body.innerHTML = "<div id='twu-tokens-app'></div>";
        await import("../src/app");
        for (let i = 0; i < 10; i++) {
            await new Promise((r) => setTimeout(r, 0));
        }
        expect(calls.length).toBeGreaterThan(0);
        expect(calls.every((u) => u.indexOf("/bin/twu-design-tokens/tokens.json") === 0)).toBe(true);
        const root = document.getElementById("twu-tokens-app")!;
        // the side panel: the library, open, with its version
        expect(root.querySelector(".twu-Console-item.is-active .twu-Console-itemTitle")!.textContent).toBe("Brand");
        expect(root.querySelector(".twu-Console-itemNote")!.textContent).toBe("brand · 1 version");
        expect(root.querySelector(".twu-Console-child[aria-current]")!.textContent).toBe("v1latest");
        expect(root.querySelector(".twu-Console-title")!.textContent).toContain("Brand v1");
        expect(root.querySelector(".twu-Tokens-tree")).not.toBeNull();
    });
});
