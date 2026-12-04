import { util } from "../src/core/util";

describe("util", () => {
    it("escapes markup", () => {
        expect(util.esc("<a href=\"x\">'&'</a>")).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
        expect(util.esc(undefined)).toBe("");
    });

    it("builds attributes", () => {
        expect(util.attrs({ a: "1", b: true, c: false, d: null, e: ["x", undefined, "", "y"], f: [] }))
            .toBe(" a=\"1\" b=\"\" e=\"x y\"");
    });

    it("converts between repository and URL paths", () => {
        expect(util.toUrlPath("/content/a/jcr:content/root")).toBe("/content/a/_jcr_content/root");
        expect(util.toUrlPath("/apps/x/cq:dialog.infinity.json")).toBe("/apps/x/_cq_dialog.infinity.json");
        expect(util.toRepoPath("/mnt/override/apps/x/_cq_dialog")).toBe("/mnt/override/apps/x/cq:dialog");
        expect(util.toRepoPath("/content/a/_jcr_content")).toBe("/content/a/jcr:content");
    });

    it("reads nested values by field name", () => {
        const data = { title: "T", image: { fileName: "a.png" } };
        expect(util.getByName(data, "./title")).toBe("T");
        expect(util.getByName(data, "./image/fileName")).toBe("a.png");
        expect(util.getByName(data, "./missing/x")).toBeUndefined();
        expect(util.scopeFor("./a/b", 1)).toEqual({ a: { b: 1 } });
    });

    it("annotates paths, keeping the real path of inlined includes", () => {
        const tree: any = {
            content: { items: { shared: { "twu:path": "/apps/lib/shared", items: { f: { name: "./f" } } } } }
        };
        util.annotate(tree, "/apps/x/cq:dialog", "cq:dialog");
        expect(tree.content.__path).toBe("/apps/x/cq:dialog/content");
        expect(tree.content.items.shared.__path).toBe("/apps/lib/shared");
        expect(tree.content.items.shared.items.f.__path).toBe("/apps/lib/shared/items/f");
        expect(Object.keys(tree.content)).toEqual(["items"]); // non-enumerable
    });

    it("normalises values", () => {
        expect(util.bool("true")).toBe(true);
        expect(util.bool(undefined, true)).toBe(true);
        expect(util.bool("false", true)).toBe(false);
        expect(util.toArray("a")).toEqual(["a"]);
        expect(util.toArray([1, 2])).toEqual(["1", "2"]);
        expect(util.toIsoDate("Thu Dec 03 2026 14:30:00 GMT+0000")).toBe("2026-12-03T14:30:00.000Z");
        expect(util.encodeParam("/content/cq:tags")).toBe("%2fcontent%2fcq%3atags");
        expect(util.pagePath("/content/site/en/jcr:content/root/x")).toBe("/content/site/en");
    });
});
