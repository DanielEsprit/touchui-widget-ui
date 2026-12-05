import { config, editorConfig } from "../src/core/namespace";
import {
    DEFAULT_SETTINGS, THEME_STYLE_ID, applySettings, editorRules, inheritedValue, kindOf, loadSettings, sectionKey, themeCss,
    withDefaults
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

    it("keeps per-section values, empty by default", () => {
        const s = withDefaults({ headerAccent: "#00ff00", sidebarPaddingY: "20px", cardsCard: "nope", multifieldGap: -1 } as any);
        expect(s.headerAccent).toBe("#00ff00");
        expect(s.sidebarPaddingY).toBe(20);
        expect(s.cardsCard).toBe("");
        expect(s.multifieldGap).toBe("");
        expect(DEFAULT_SETTINGS.headerText).toBe("");
        expect(kindOf("headerAccent")).toBe("color");
        expect(kindOf("cardsRadiusControl")).toBe("size");
        expect(kindOf("gap")).toBe("size");
        expect("headerRadiusControl" in DEFAULT_SETTINGS).toBe(false);
    });

    it("scopes section colours and spacing to their part of the dialog", () => {
        const css = themeCss({ headerCard: "#101010", headerPaddingY: 10, sidebarAccent: "#ff0000", multifieldCardBorder: "#00f",
            cardsGap: 24 } as any);
        expect(css).toContain(":root .twu-theme-cards form.cq-dialog > ._coral-Dialog-header,\n:root .twu-theme-cards form.cq-dialog > coral-dialog-footer {");
        expect(css).toContain("--twu-card: #101010;");
        expect(css).toContain("--twu-header-padding-y: 10px;");
        expect(css).toMatch(/coral-tablist \{\s+--twu-accent: #ff0000;\s+--twu-accent-tint: color-mix\(in srgb, #ff0000 10%, transparent\);/);
        expect(css).toMatch(/coral-multifield \{\s+--twu-card-border: #00f;\s+--twu-multifield-border: #00f;/);
        expect(css).toMatch(/coral-panelstack,\n.*:not\(:has\(> coral-tabview\)\) \{\s+--twu-gap: 24px;/);
        // the tooltip selector gets no section rules
        expect(css).not.toContain(".twu-Tooltip form.cq-dialog");
        expect(themeCss({})).not.toContain("coral-multifield");
    });

    it("shows what an empty section value follows", () => {
        const s = withDefaults({ accent: "#123456", cardPadding: 30, cardsAccent: "#abcdef" } as any);
        expect(inheritedValue(s, "header", "accent")).toBe("#123456");
        expect(inheritedValue(s, "multifield", "accent")).toBe("#abcdef");
        expect(inheritedValue(s, "cards", "paddingX")).toBe(30);
        expect(inheritedValue(s, "sidebar", "paddingY")).toBe(16);
        expect(sectionKey("multifield", "cardBorder")).toBe("multifieldCardBorder");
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
