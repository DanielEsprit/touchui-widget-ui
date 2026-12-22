package com.touchuiplus.core.settings;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.touchuiplus.core.servlets.SettingsServletAccess;

import io.wcm.testing.mock.aem.junit5.AemContext;
import io.wcm.testing.mock.aem.junit5.AemContextExtension;

@ExtendWith(AemContextExtension.class)
class SettingsTest {

    private final AemContext context = new AemContext();

    private void components() {
        context.create().resource("/apps/site/components/teaser", "jcr:primaryType", "cq:Component",
                "jcr:title", "Teaser", "componentGroup", "Site - Content");
        context.create().resource("/apps/site/components/teaser/cq:dialog", "jcr:primaryType", "nt:unstructured");
        context.create().resource("/apps/site/components/title", "jcr:primaryType", "cq:Component",
                "jcr:title", "Title", "componentGroup", "Site - Content", "sling:resourceSuperType", "core/title");
        context.create().resource("/apps/site/components/page", "jcr:primaryType", "cq:Component",
                "componentGroup", ".hidden");
        context.create().resource("/apps/site/clientlibs/x", "jcr:primaryType", "cq:Component");
    }

    @Test
    void parsesAndChecksValues() {
        assertEquals("#0f62fe", Settings.parse("accent", Settings.Kind.COLOR, new String[] { " #0f62fe " }));
        assertEquals("rgba(1, 2, 3, 0.5)", Settings.parse("accent", Settings.Kind.COLOR, new String[] { "rgba(1, 2, 3, 0.5)" }));
        assertThrows(IllegalArgumentException.class,
                () -> Settings.parse("accent", Settings.Kind.COLOR, new String[] { "red;}body{display:none" }));
        assertEquals(24L, Settings.parse("gap", Settings.Kind.SIZE, new String[] { "24px" }));
        assertThrows(IllegalArgumentException.class, () -> Settings.parse("gap", Settings.Kind.SIZE, new String[] { "-1" }));
        assertNull(Settings.parse("gap", Settings.Kind.SIZE, new String[] { "" }));
        assertEquals(Boolean.FALSE, Settings.parse("enabled", Settings.Kind.BOOLEAN, new String[] { "false" }));
        assertArrayEquals(new String[] { "site/components/", "core/title" },
                (String[]) Settings.parse("includeTypes", Settings.Kind.TYPES, new String[] { "site/components/", "/apps/core/title", "" }));
        assertThrows(IllegalArgumentException.class,
                () -> Settings.parse("includeTypes", Settings.Kind.TYPES, new String[] { "a b" }));
        assertNull(Settings.parse("includeGroups", Settings.Kind.GROUPS, new String[] { "" }));
    }

    @Test
    void acceptsDesignTokenReferences() {
        String ref = "${design:token.color.brand.primary}";
        assertEquals(ref, Settings.parse("accent", Settings.Kind.COLOR, new String[] { " " + ref + " " }));
        assertEquals("${design:token.forms.gap}", Settings.parse("gap", Settings.Kind.SIZE, new String[] { "${design:token.forms.gap}" }));
        assertTrue(Settings.isReference("${page:lastModified|date:d MMM yyyy}"));
        // only a whole reference, nothing around it (the value ends up in a stylesheet)
        assertThrows(IllegalArgumentException.class,
                () -> Settings.parse("accent", Settings.Kind.COLOR, new String[] { ref + ";x" }));
        Map<String, Object> props = new HashMap<>();
        props.put("accent", ref);
        props.put("gap", "${design:token.forms.gap}");
        props.put("cardPadding", 16L);
        Map<String, Object> read = Settings.read(new org.apache.sling.api.wrappers.ValueMapDecorator(props));
        assertEquals(ref, read.get("accent"));
        assertEquals("${design:token.forms.gap}", read.get("gap"));
        assertEquals(16L, read.get("cardPadding"));
    }

    @Test
    void siteSettingsFollowTheConfigurationBrowser() throws Exception {
        context.create().resource("/conf/site", "jcr:primaryType", "sling:Folder", "jcr:title", "Site");
        context.create().resource("/conf/site/settings", "jcr:primaryType", "sling:Folder");
        context.create().resource("/content/site", "jcr:primaryType", "cq:Page");
        context.create().resource("/content/site/jcr:content", "cq:conf", "/conf/site");
        context.create().resource("/content/site/en", "jcr:primaryType", "cq:Page");
        Map<String, String[]> global = new HashMap<>();
        global.put("accent", new String[] { "#ff0000" });
        SettingsStore.save(context.resourceResolver(), global);

        // no own settings yet: the page gets the global ones, the console starts from them
        JsonObject page = JsonParser.parseString(SettingsServletAccess.configForPath(context.resourceResolver(), "/content/site/en")).getAsJsonObject();
        assertEquals("global", page.get("scope").getAsString());
        JsonObject console = JsonParser.parseString(SettingsServletAccess.config(context.resourceResolver(), "/conf/site")).getAsJsonObject();
        assertEquals(false, console.get("own").getAsBoolean());
        assertEquals("#ff0000", console.getAsJsonObject("settings").get("accent").getAsString());

        // own settings, switched on: the page gets them
        Map<String, String[]> own = new HashMap<>();
        own.put("accent", new String[] { "${design:token.color.brand}" });
        String path = SiteSettings.read(context.resourceResolver(), "/conf/site").path();
        SettingsStore.save(context.resourceResolver(), path, own);
        SiteSettings.enable(context.resourceResolver(), "/conf/site", true);
        page = JsonParser.parseString(SettingsServletAccess.configForPath(context.resourceResolver(), "/content/site/en")).getAsJsonObject();
        assertEquals("site", page.get("scope").getAsString());
        assertEquals("${design:token.color.brand}", page.getAsJsonObject("settings").get("accent").getAsString());

        // switched off in the Configuration Browser: back to the global ones
        SiteSettings.enable(context.resourceResolver(), "/conf/site", false);
        page = JsonParser.parseString(SettingsServletAccess.configForPath(context.resourceResolver(), "/content/site/en")).getAsJsonObject();
        assertEquals("#ff0000", page.getAsJsonObject("settings").get("accent").getAsString());

        JsonObject site = JsonParser.parseString(SettingsServletAccess.sites(context.resourceResolver())).getAsJsonObject()
                .getAsJsonArray("containers").get(0).getAsJsonObject();
        assertEquals("/conf/site", site.get("path").getAsString());
        assertEquals(false, site.get("dialogSettings").getAsBoolean());
        assertEquals(true, site.get("ownDialogSettings").getAsBoolean());
        assertThrows(IllegalArgumentException.class,
                () -> SiteSettings.enable(context.resourceResolver(), "/conf/touch-widget-ui", true));
    }

    @Test
    void knowsTheSectionSettings() {
        assertEquals(Settings.Kind.COLOR, Settings.KEYS.get("headerAccent"));
        assertEquals(Settings.Kind.COLOR, Settings.KEYS.get("multifieldCardBorder"));
        assertEquals(Settings.Kind.SIZE, Settings.KEYS.get("sidebarPaddingY"));
        assertEquals(Settings.Kind.SIZE, Settings.KEYS.get("cardsRadiusControl"));
        assertNull(Settings.KEYS.get("headerRadiusControl"));
        assertEquals("#123", Settings.parse("headerCard", Settings.Kind.COLOR, new String[] { "#123" }));
        assertNull(Settings.parse("headerCard", Settings.Kind.COLOR, new String[] { "" }));
        assertThrows(IllegalArgumentException.class,
                () -> Settings.parse("headerCard", Settings.Kind.COLOR, new String[] { "red;}" }));
    }

    @Test
    void listsComponentsAndGroups() {
        components();
        List<ComponentIndex.Entry> list = ComponentIndex.list(context.resourceResolver());
        assertEquals(Arrays.asList("site/components/page", "site/components/teaser", "site/components/title"),
                list.stream().map(e -> e.resourceType).collect(java.util.stream.Collectors.toList()));
        assertEquals(Arrays.asList("site/components/teaser", "site/components/title"),
                ComponentIndex.groups(list).get("Site - Content"));
        assertTrue(list.get(2).hasDialog);
    }

    @Test
    void savesReadsAndResolvesGroups() throws Exception {
        components();
        Map<String, String[]> params = new HashMap<>();
        params.put("enabled", new String[] { "true" });
        params.put("accent", new String[] { "#ff0000" });
        params.put("gap", new String[] { "12" });
        params.put("includeGroups", new String[] { "Site - Content" });
        params.put("excludeTypes", new String[] { "site/components/title" });
        params.put("unknown", new String[] { "x" });
        SettingsStore.save(context.resourceResolver(), params);

        Map<String, Object> stored = SettingsStore.read(context.resourceResolver());
        assertEquals("#ff0000", stored.get("accent"));
        assertEquals(12L, stored.get("gap"));
        assertEquals(null, stored.get("unknown"));

        Map<String, List<String>> rules = SettingsStore.editorRules(context.resourceResolver(), stored);
        assertEquals(Arrays.asList("site/components/teaser", "site/components/title"), rules.get("enabledResourceTypes"));
        assertEquals(Arrays.asList("site/components/title"), rules.get("disabledResourceTypes"));

        // empty values go back to the default; without include rules every component is enabled
        params.clear();
        params.put("accent", new String[] { "" });
        params.put("includeGroups", new String[0]);
        SettingsStore.save(context.resourceResolver(), params);
        stored = SettingsStore.read(context.resourceResolver());
        assertNull(stored.get("accent"));
        assertEquals(Arrays.asList("*"), SettingsStore.editorRules(context.resourceResolver(), stored).get("enabledResourceTypes"));

        JsonObject json = JsonParser.parseString(SettingsServletAccess.config(context.resourceResolver())).getAsJsonObject();
        assertEquals(12, json.getAsJsonObject("settings").get("gap").getAsInt());
        assertEquals("*", json.getAsJsonObject("editor").getAsJsonArray("enabledResourceTypes").get(0).getAsString());

        JsonObject comps = JsonParser.parseString(
                SettingsServletAccess.components(ComponentIndex.list(context.resourceResolver()))).getAsJsonObject();
        assertEquals(3, comps.getAsJsonArray("components").size());
        assertEquals("Site - Content", comps.getAsJsonArray("groups").get(1).getAsString());

        SettingsStore.reset(context.resourceResolver());
        assertTrue(SettingsStore.read(context.resourceResolver()).isEmpty());
    }
}
