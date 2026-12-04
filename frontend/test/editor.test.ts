import { editorConfig } from "../src/core/namespace";
import { isEnabledFor, matchDialogRequest, matchesRule, typeFromDialogPath } from "../src/editor/hook";

describe("editor hook", () => {
    const original = { ...editorConfig };
    afterEach(() => Object.assign(editorConfig, original));

    it("matches resource type rules", () => {
        expect(matchesRule("a/b/c", "*")).toBe(true);
        expect(matchesRule("a/b/c", "a/b/")).toBe(true);
        expect(matchesRule("a/bc", "a/b/")).toBe(false);
        expect(matchesRule("a/b/c", "a/b/c")).toBe(true);
    });

    it("is enabled for every component by default, minus the disabled ones", () => {
        expect(isEnabledFor("core/wcm/components/teaser/v2/teaser")).toBe(true);
        editorConfig.disabledResourceTypes = ["core/wcm/components/"];
        expect(isEnabledFor("core/wcm/components/teaser/v2/teaser")).toBe(false);
        expect(isEnabledFor("mysite/components/hero")).toBe(true);
        expect(isEnabledFor(undefined)).toBe(false);
    });

    it("parses the editor's dialog request", () => {
        const url = "http://localhost:4502/mnt/override/apps/mysite/components/hero/_cq_dialog.html" +
            "/content/site/en/jcr:content/root/hero?resourceType=mysite%2Fcomponents%2Fhero";
        expect(matchDialogRequest(url)).toEqual({
            dialogPath: "/mnt/override/apps/mysite/components/hero/_cq_dialog",
            contentPath: "/content/site/en/jcr:content/root/hero",
            resourceType: "mysite/components/hero"
        });
        expect(matchDialogRequest("/mnt/override/apps/x/_cq_dialog.infinity.json")).toBeNull();
        expect(matchDialogRequest("/content/site/en.html")).toBeNull();
    });

    it("derives the type from the dialog path when the URL has none", () => {
        expect(typeFromDialogPath("/mnt/override/apps/mysite/components/hero/_cq_dialog")).toBe("mysite/components/hero");
        editorConfig.enabledResourceTypes = ["mysite/components/"];
        expect(matchDialogRequest("/mnt/override/apps/mysite/components/hero/_cq_dialog.html/content/x")).not.toBeNull();
        expect(matchDialogRequest("/mnt/override/libs/core/wcm/components/text/v2/text/_cq_dialog.html/content/x")).toBeNull();
    });
});
