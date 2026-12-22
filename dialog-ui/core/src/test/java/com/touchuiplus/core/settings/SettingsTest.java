package com.touchuiplus.core.settings;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ResourceResolver;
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

    private static JsonObject json(String s) {
        return JsonParser.parseString(s).getAsJsonObject();
    }

    private static Map<String, String[]> accent(String value) {
        Map<String, String[]> params = new HashMap<>();
        params.put("accent", new String[] { value });
        return params;
    }

    @Test
    void designsAreCreatedRenamedAndDeleted() throws Exception {
        ResourceResolver resolver = context.resourceResolver();
        assertEquals(0, json(SettingsServletAccess.designs(resolver)).getAsJsonArray("designs").size());

        assertEquals("brand-blue", DialogDesigns.create(resolver, "  Brand Blue ").id);
        assertEquals("brand-blue-2", DialogDesigns.create(resolver, "Brand: Blue!").id);
        assertEquals("grosse", DialogDesigns.create(resolver, "Gr\u00f6\u00dfe").id);
        assertEquals("design", DialogDesigns.create(resolver, "\u6697").id);
        assertThrows(IllegalArgumentException.class, () -> DialogDesigns.create(resolver, " "));
        assertThrows(IllegalArgumentException.class, () -> DialogDesigns.create(resolver, "brand blue"));

        DialogDesigns.save(resolver, "brand-blue", accent("#0000ff"));
        DialogDesigns.rename(resolver, "brand-blue", "Corporate");
        assertThrows(IllegalArgumentException.class, () -> DialogDesigns.rename(resolver, "design", "corporate"));
        JsonObject design = json(SettingsServletAccess.config(resolver, "brand-blue"));
        assertEquals("Corporate", design.getAsJsonObject("design").get("title").getAsString());
        assertEquals("#0000ff", design.getAsJsonObject("settings").get("accent").getAsString());

        DialogDesigns.delete(resolver, "brand-blue");
        assertNull(DialogDesigns.get(resolver, "brand-blue"));
        assertThrows(IllegalArgumentException.class, () -> SettingsServletAccess.config(resolver, "brand-blue"));
        assertThrows(IllegalArgumentException.class, () -> DialogDesigns.save(resolver, "../settings", accent("#000")));
    }

    @Test
    void sitesChooseADesign() throws Exception {
        ResourceResolver resolver = context.resourceResolver();
        for (String conf : new String[] { "/conf/global", "/conf/site", "/conf/site/en" }) {
            context.create().resource(conf, "jcr:primaryType", "sling:Folder", "jcr:title", conf.substring(6));
            context.create().resource(conf + "/settings", "jcr:primaryType", "sling:Folder");
        }
        context.create().resource("/content/site", "jcr:primaryType", "cq:Page");
        context.create().resource("/content/site/jcr:content", "cq:conf", "/conf/site");
        context.create().resource("/content/site/en", "jcr:primaryType", "cq:Page");
        context.create().resource("/content/site/en/jcr:content", "cq:conf", "/conf/site/en");
        context.create().resource("/content/other", "jcr:primaryType", "cq:Page");
        DialogDesigns.create(resolver, "Red");
        DialogDesigns.save(resolver, "red", accent("#ff0000"));
        DialogDesigns.create(resolver, "Brand");
        DialogDesigns.save(resolver, "brand", accent("${design:token.color.brand}"));

        // nothing chosen: the built-in design
        JsonObject page = json(SettingsServletAccess.configForPath(resolver, "/content/site/en"));
        assertFalse(page.has("design"));
        assertEquals(0, page.getAsJsonObject("settings").size());
        assertEquals("*", page.getAsJsonObject("editor").getAsJsonArray("enabledResourceTypes").get(0).getAsString());

        // chosen for the site: nested configurations follow it, the reference is left for the browser
        SiteSettings.choose(resolver, "/conf/site", "brand");
        page = json(SettingsServletAccess.configForPath(resolver, "/content/site/en"));
        assertEquals("brand", page.getAsJsonObject("design").get("id").getAsString());
        assertEquals("${design:token.color.brand}", page.getAsJsonObject("settings").get("accent").getAsString());

        // the global configuration's design is for every site without one, and for content without a configuration
        SiteSettings.choose(resolver, "/conf/global", "red");
        assertEquals("brand", SiteSettings.forPath(resolver, "/content/site").id);
        assertEquals("red", SiteSettings.forPath(resolver, "/content/other").id);
        assertEquals("red", SiteSettings.forPath(resolver, null).id);

        // one in use is not deleted
        JsonObject listed = json(SettingsServletAccess.designs(resolver)).getAsJsonArray("designs").get(0).getAsJsonObject();
        assertEquals("/conf/site", listed.getAsJsonArray("usedBy").get(0).getAsJsonObject().get("path").getAsString());
        assertThrows(IllegalArgumentException.class, () -> DialogDesigns.delete(resolver, "brand"));

        JsonObject site = json(SettingsServletAccess.site(resolver, "/conf/site"));
        assertEquals("brand", site.get("dialogDesign").getAsString());
        assertEquals(2, site.getAsJsonArray("designs").size());
        assertThrows(IllegalArgumentException.class, () -> SiteSettings.choose(resolver, "/conf/site", "nope"));
        assertThrows(IllegalArgumentException.class, () -> SiteSettings.choose(resolver, "/conf/touch-widget-ui", "red"));

        // not chosen any more: the global configuration's
        SiteSettings.choose(resolver, "/conf/site", "");
        assertEquals("red", SiteSettings.forPath(resolver, "/content/site").id);
        DialogDesigns.delete(resolver, "brand");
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
        DialogDesigns.create(context.resourceResolver(), "Test");
        params.put("enabled", new String[] { "true" });
        params.put("accent", new String[] { "#ff0000" });
        params.put("gap", new String[] { "12" });
        params.put("includeGroups", new String[] { "Site - Content" });
        params.put("excludeTypes", new String[] { "site/components/title" });
        params.put("unknown", new String[] { "x" });
        DialogDesigns.save(context.resourceResolver(), "test", params);

        Map<String, Object> stored = DialogDesigns.settings(context.resourceResolver(), "test");
        assertEquals("#ff0000", stored.get("accent"));
        assertEquals(12L, stored.get("gap"));
        assertEquals(null, stored.get("unknown"));

        Map<String, List<String>> rules = DialogDesigns.editorRules(context.resourceResolver(), stored);
        assertEquals(Arrays.asList("site/components/teaser", "site/components/title"), rules.get("enabledResourceTypes"));
        assertEquals(Arrays.asList("site/components/title"), rules.get("disabledResourceTypes"));

        // empty values go back to the default; without include rules every component is enabled
        params.clear();
        params.put("accent", new String[] { "" });
        params.put("includeGroups", new String[0]);
        DialogDesigns.save(context.resourceResolver(), "test", params);
        stored = DialogDesigns.settings(context.resourceResolver(), "test");
        assertNull(stored.get("accent"));
        assertEquals(Arrays.asList("*"), DialogDesigns.editorRules(context.resourceResolver(), stored).get("enabledResourceTypes"));

        JsonObject json = JsonParser.parseString(SettingsServletAccess.config(context.resourceResolver(), "test")).getAsJsonObject();
        assertEquals(12, json.getAsJsonObject("settings").get("gap").getAsInt());
        assertEquals("*", json.getAsJsonObject("editor").getAsJsonArray("enabledResourceTypes").get(0).getAsString());

        JsonObject comps = JsonParser.parseString(
                SettingsServletAccess.components(ComponentIndex.list(context.resourceResolver()))).getAsJsonObject();
        assertEquals(3, comps.getAsJsonArray("components").size());
        assertEquals("Site - Content", comps.getAsJsonArray("groups").get(1).getAsString());

        DialogDesigns.reset(context.resourceResolver(), "test");
        assertTrue(DialogDesigns.settings(context.resourceResolver(), "test").isEmpty());
        assertEquals("Test", DialogDesigns.get(context.resourceResolver(), "test").title);
    }
}
