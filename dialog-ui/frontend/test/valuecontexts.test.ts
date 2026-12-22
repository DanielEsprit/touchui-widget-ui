import { config, editorConfig } from "../src/core/namespace";
import { DEFAULT_SETTINGS, THEME_STYLE_ID, loadSettings, resolveReferences, themeCss, withDefaults } from "../src/core/settings";
import { mockFetch } from "./helpers";

const ACCENT = "${design:token.color.brand.primary}";
const GAP = "${design:token.forms.title.padding}";

describe("settings that hold value references", () => {
    const originalConfig = { ...config };
    const originalEditor = { ...editorConfig };
    beforeEach(() => {
        history.replaceState(null, "", "/editor.html/content/site/en.html");
        config.settingsUrl = "/bin/touch-widget-ui/config.json";
        mockFetch((url) => url.indexOf("/bin/touch-widget-ui/config.json") === 0
            ? { body: { settings: { accent: ACCENT, gap: GAP, cardPadding: 20 } } } : undefined);
    });
    afterEach(() => {
        Object.assign(config, originalConfig);
        Object.assign(editorConfig, originalEditor);
        delete (window as any).ValueContexts;
        document.getElementById(THEME_STYLE_ID)?.remove();
        history.replaceState(null, "", "/");
        vi.unstubAllGlobals();
    });

    it("are kept in the console and resolved for the preview", () => {
        expect(withDefaults({ accent: ACCENT }).accent).toBe(DEFAULT_SETTINGS.accent);
        const kept = withDefaults({ accent: ACCENT, gap: GAP as any, cardPadding: "20px" as any }, true);
        expect(kept.accent).toBe(ACCENT);
        expect(kept.gap).toBe(GAP);
        expect(kept.cardPadding).toBe(20);
        const resolved = resolveReferences(kept, { [ACCENT]: "#1d4ed8", [GAP]: "16px" });
        expect(resolved.accent).toBe("#1d4ed8");
        expect(resolved.gap).toBe(16);
        expect(themeCss(resolved)).toContain("--twu-accent: #1d4ed8;");
        expect(resolveReferences(withDefaults({ accent: "${design:token.nope}" }, true), {}).accent).toBe(DEFAULT_SETTINGS.accent);
    });

    it("get their values from value contexts in the page editor", async () => {
        const resolve = vi.fn(async () => ({ [ACCENT]: "#1d4ed8", [GAP]: "1rem" }));
        (window as any).ValueContexts = { contexts: { resolve } };
        const s = await loadSettings(true);
        expect(resolve).toHaveBeenCalledWith("/content/site/en", [ACCENT, GAP]);
        expect(s!.accent).toBe("#1d4ed8");
        expect(s!.gap).toBe(16);
        expect(s!.cardPadding).toBe(20);
        expect(document.getElementById(THEME_STYLE_ID)!.textContent).toContain("--twu-accent: #1d4ed8;");
    });

    it("do not let a value that is no colour into the stylesheet", async () => {
        (window as any).ValueContexts = { contexts: { resolve: async () => ({ [ACCENT]: "red;}body{display:none", [GAP]: "wide" }) } };
        const s = await loadSettings(true);
        expect(s!.accent).toBe(DEFAULT_SETTINGS.accent);
        expect(s!.gap).toBe(DEFAULT_SETTINGS.gap);
    });

    it("fall back to the defaults when value contexts are not installed", async () => {
        const s = await loadSettings(true);
        expect(s!.accent).toBe(DEFAULT_SETTINGS.accent);
        expect(s!.gap).toBe(DEFAULT_SETTINGS.gap);
        expect(s!.cardPadding).toBe(20);
    });
});
