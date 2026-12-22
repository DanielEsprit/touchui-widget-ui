import { config } from "../src/core/namespace";
import { Context } from "../src/core/context";
import { clearCache } from "../src/core/data";
import { util } from "../src/core/util";
import { resolveValue } from "../src/widgets/include";
import "../src/widgets";
import { fieldNames, mockFetch } from "./helpers";

const TF = "granite/ui/components/coral/foundation/form/textfield";
const LIB: Record<string, unknown> = {
    "/apps/lib/shared": { "sling:resourceType": TF, name: "./shared", fieldLabel: "Shared" },
    "/apps/lib/param": {
        "sling:resourceType": "granite/ui/components/coral/foundation/container",
        items: {
            text: { "sling:resourceType": TF, name: "./text", fieldLabel: "${{label:Link}} text", required: "${{(Boolean)required:false}}" },
            nested: { "sling:resourceType": "acs-commons/granite/ui/components/include", path: "${{fields:/apps/lib/inner}}", namespace: "inner" }
        }
    },
    "/apps/lib/inner": { "sling:resourceType": TF, name: "./url", fieldLabel: "${{label:URL}}" }
};

async function render(items: Record<string, unknown>): Promise<Document> {
    const root = util.annotate({ "sling:resourceType": "granite/ui/components/coral/foundation/container", items }, "/apps/x/cq:dialog/content", "content");
    const ctx = new Context({ contentPath: "/content/x", dialogPath: "/apps/x/cq:dialog" });
    const html = await ctx.render(root);
    return new DOMParser().parseFromString("<form>" + html + "</form>", "text/html");
}

describe("includes (without the server resolver)", () => {
    beforeEach(() => {
        clearCache();
        config.resolver = "none";
        mockFetch((url) => {
            const path = url.replace(/\.infinity\.json$/, "");
            return LIB[path] ? { body: LIB[path] } : undefined;
        });
    });
    afterEach(() => {
        config.resolver = "server";
    });

    it("renders the Coral 3 and the older foundation include", async () => {
        const doc = await render({
            a: { "sling:resourceType": "granite/ui/components/coral/foundation/include", path: "/apps/lib/shared" },
            b: { "sling:resourceType": "/libs/granite/ui/components/foundation/include", path: "/apps/lib/shared" }
        });
        expect(doc.querySelectorAll("input[name='./shared']")).toHaveLength(2);
    });

    it("applies ACS Commons parameters and namespaces, also to nested includes", async () => {
        const doc = await render({
            cta: {
                "sling:resourceType": "acs-commons/granite/ui/components/include", path: "/apps/lib/param", namespace: "cta",
                parameters: { label: "Button", required: "true" }
            },
            plain: { "sling:resourceType": "acs-commons/components/authoring/include", path: "/apps/lib/param" }
        });
        expect(fieldNames(doc)).toEqual(["./cta/inner/url", "./cta/text", "./inner/url", "./text"]);
        const labels = Array.from(doc.querySelectorAll("label")).map((l) => l.textContent);
        expect(labels).toEqual(["Button text *", "Button", "Link text", "URL"]);
    });

    it("keeps types for whole-value placeholders", () => {
        const scope = { parameters: { n: "5", on: "true" }, namespace: "" };
        expect(resolveValue("${{(Long)n}}", scope)).toBe(5);
        expect(resolveValue("${{(Boolean)on}}", scope)).toBe(true);
        expect(resolveValue("${{(Boolean)off:false}}", scope)).toBe(false);
        expect(resolveValue("a ${{n}} b ${{x:y}}", scope)).toBe("a 5 b y");
    });
});
