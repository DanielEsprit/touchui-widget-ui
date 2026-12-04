import { config } from "../src/core/namespace";
import { clearCache, loadDialog } from "../src/core/data";
import { mockFetch } from "./helpers";

const DIALOG = "/mnt/override/apps/x/_cq_dialog";
const RESOLVED = { "sling:resourceType": "cq/gui/components/authoring/dialog", "jcr:title": "resolved" };
const RAW = { "sling:resourceType": "cq/gui/components/authoring/dialog", "jcr:title": "raw" };

describe("loading the dialog structure", () => {
    beforeEach(() => {
        clearCache();
        config.resolver = "server";
    });

    it("asks the resolver for the dialog of this resource", async () => {
        const { calls } = mockFetch((url) => (url.indexOf(".twu.json") >= 0 ? { body: RESOLVED } : undefined));
        const dialog = await loadDialog(DIALOG, "/content/a/jcr:content/x", "x");
        expect(dialog["jcr:title"]).toBe("resolved");
        expect(dialog.__path).toBe("/mnt/override/apps/x/cq:dialog");
        expect(calls).toEqual(["/mnt/override/apps/x/_cq_dialog.twu.json/content/a/_jcr_content/x?resourceType=x"]);
    });

    it("falls back to .infinity.json when the resolver is not installed, and remembers that", async () => {
        const { calls } = mockFetch((url) => (url.endsWith(".infinity.json") ? { body: RAW } : undefined));
        expect((await loadDialog(DIALOG, "/content/a"))["jcr:title"]).toBe("raw");
        expect((await loadDialog(DIALOG, "/content/b"))["jcr:title"]).toBe("raw");
        expect(calls.filter((u) => u.indexOf(".twu.json") >= 0)).toHaveLength(1);
    });

    it("caches per dialog and content", async () => {
        const { calls } = mockFetch(() => ({ body: RESOLVED }));
        await loadDialog(DIALOG, "/content/a");
        await loadDialog(DIALOG, "/content/a");
        await loadDialog(DIALOG, "/content/b");
        expect(calls).toHaveLength(2);
    });

    it("uses .infinity.json when the resolver is switched off", async () => {
        config.resolver = "none";
        const { calls } = mockFetch(() => ({ body: RAW }));
        await loadDialog(DIALOG, "/content/a");
        expect(calls).toEqual(["/mnt/override/apps/x/_cq_dialog.infinity.json"]);
    });
});
