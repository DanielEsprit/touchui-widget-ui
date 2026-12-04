import { config, editorConfig } from "../src/core/namespace";
import {
    DEFAULT_SETTINGS, THEME_STYLE_ID, applySettings, editorRules, loadSettings, themeCss, withDefaults
} from "../src/core/settings";
import { isEnabledFor, matchDialogRequest, parseDialogRequest } from "../src/editor/hook";

describe("central settings", () => {
    const originalConfig = { ...config };
    const originalEditor = { ...editorConfig };
    afterEach(() => {
        Object.assign(config, originalConfig);
        Object.assign(editorConfig, originalEditor);
        document.getElementById(THEME_STYLE_ID)?.remove();
        vi.restoreAllMocks();
    });

    it("fills in defaults and drops invalid values", () => {
        const s = withDefaults({ accent: "red;}body{x:y", gap: "12" as any, navTabs: "false" as any, cardBorder: "#abc" });
        expect(s.accent).toBe(DEFAULT_SETTINGS.accent);
        expect(s.gap).toBe(12);
        expect(s.navTabs).toBe(false);
        expect(s.cardBorder).toBe("#abc");
    });

    it("writes the theme as --twu-* properties", () => {
        const css = themeCss({ accent: "#ff0000", cardPadding: 32 });
        expect(css).toContain(":root .twu-theme-cards, :root .twu-Tooltip {");
        expect(css).toContain("--twu-accent: #ff0000;");
        expect(css).toContain("--twu-card-padding: 32px;");
        expect(css).toContain("--twu-accent-tint: color-mix(in srgb, #ff0000 10%, transparent);");
    });

    it("turns type and group rules into editor rules", () => {
        expect(editorRules(withDefaults({}))).toEqual({ enabledResourceTypes: ["*"], disabledResourceTypes: [] });
        const s = withDefaults({ includeGroups: ["Content"], includeTypes: ["a/x"], excludeGroups: ["Legacy"] });
        expect(editorRules(s, { Content: ["a/x", "a/y"], Legacy: ["a/old"] })).toEqual({
            enabledResourceTypes: ["a/x", "a/y"], disabledResourceTypes: ["a/old"]
        });
    });

    it("applies the settings to the editor, the features and the theme", () => {
        applySettings({
            settings: { enabled: false, search: false, accent: "#00ff00" },
            editor: { enabledResourceTypes: ["mysite/components/"], disabledResourceTypes: ["mysite/components/old"] }
        });
        expect(editorConfig.enabled).toBe(false);
        expect(config.search).toBe(false);
        expect(isEnabledFor("mysite/components/teaser")).toBe(true);
        expect(isEnabledFor("mysite/components/old")).toBe(false);
        expect(isEnabledFor("core/wcm/components/text")).toBe(false);
        expect(document.getElementById(THEME_STYLE_ID)!.textContent).toContain("--twu-accent: #00ff00;");

        const url = "/mnt/override/apps/mysite/components/teaser/_cq_dialog.html/content/x";
        expect(parseDialogRequest(url)!.componentType).toBe("mysite/components/teaser");
        expect(matchDialogRequest(url)).toBeNull(); // switched off
        editorConfig.enabled = true;
        expect(matchDialogRequest(url)).not.toBeNull();
    });

    it("loads the settings from settingsUrl", async () => {
        config.settingsUrl = "/bin/touch-widget-ui/config.json";
        const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
            settings: { resizable: false }, editor: { enabledResourceTypes: ["*"], disabledResourceTypes: ["x/y"] }
        })));
        const s = await loadSettings(true);
        expect(fetchMock).toHaveBeenCalledWith("/bin/touch-widget-ui/config.json", expect.anything());
        expect(s!.resizable).toBe(false);
        expect(config.resizable).toBe(false);
        expect(editorConfig.disabledResourceTypes).toEqual(["x/y"]);
    });

    it("keeps the defaults when the settings cannot be loaded", async () => {
        config.settingsUrl = "/bin/touch-widget-ui/config.json";
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 404 }));
        expect(await loadSettings(true)).toBeNull();
        expect(editorConfig.enabledResourceTypes).toEqual(["*"]);
    });
});
