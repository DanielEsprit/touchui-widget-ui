package com.touchuiplus.tokens;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ValueMap;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import com.touchuiplus.shared.JsonReader;

import io.wcm.testing.mock.aem.junit5.AemContext;
import io.wcm.testing.mock.aem.junit5.AemContextExtension;

@ExtendWith(AemContextExtension.class)
class DesignTokensTest {

    private final AemContext context = new AemContext();

    static final String BRAND = "{"
            + "\"color\": {\"$type\": \"color\","
            + "  \"brand\": {\"primary\": {\"$value\": \"#1473e6\", \"$description\": \"Main brand colour\"}},"
            + "  \"link\": {\"$value\": \"{color.brand.primary}\"},"
            + "  \"overlay\": {\"$value\": {\"colorSpace\": \"srgb\", \"components\": [0, 0, 0], \"alpha\": 0.5}}"
            + "},"
            + "\"forms\": {\"$type\": \"dimension\","
            + "  \"title\": {\"padding\": {\"$value\": \"12px\"}, \"gap\": {\"$value\": {\"value\": 0.5, \"unit\": \"rem\"}}}"
            + "},"
            + "\"font\": {\"body\": {\"$type\": \"fontFamily\", \"$value\": [\"Adobe Clean\", \"sans-serif\"]}},"
            + "\"shadow\": {\"card\": {\"$type\": \"shadow\", \"$value\": {\"color\": \"{color.brand.primary}\", \"offsetX\": \"0px\","
            + "  \"offsetY\": \"2px\", \"blur\": \"8px\", \"spread\": \"0px\"}}},"
            + "\"$description\": \"metadata is not a token\""
            + "}";

    @Test
    void flattensTokensWithTypesAndAliases() {
        Map<String, DesignTokens.Token> tokens = DesignTokens.parse(BRAND);
        assertEquals(Arrays.asList("color.brand.primary", "color.link", "color.overlay", "forms.title.padding", "forms.title.gap",
                "font.body", "shadow.card"), new java.util.ArrayList<>(tokens.keySet()));
        DesignTokens.Token primary = tokens.get("color.brand.primary");
        assertEquals("color", primary.type);
        assertEquals("#1473e6", primary.value);
        assertEquals("Main brand colour", primary.description);
        assertEquals("${design:token.color.brand.primary}", primary.reference());

        DesignTokens.Token link = tokens.get("color.link");
        assertEquals("#1473e6", link.value);
        assertEquals("{color.brand.primary}", link.raw);
        assertEquals("color.brand.primary", link.alias);

        assertEquals("rgb(0 0 0 / 0.5)", tokens.get("color.overlay").value);
        assertEquals("dimension", tokens.get("forms.title.padding").type);
        assertEquals("0.5rem", tokens.get("forms.title.gap").value);
        assertEquals("\"Adobe Clean\", sans-serif", tokens.get("font.body").value);
        assertEquals("0px 2px 8px 0px #1473e6", tokens.get("shadow.card").value);
    }

    @Test
    void rejectsInvalidDocuments() {
        assertThrows(IllegalArgumentException.class, () -> DesignTokens.parse("{\"a\": {\"$value\": \"{missing}\"}}"));
        assertThrows(IllegalArgumentException.class,
                () -> DesignTokens.parse("{\"a\": {\"$value\": \"{b}\"}, \"b\": {\"$value\": \"{a}\"}}"));
        assertThrows(IllegalArgumentException.class, () -> DesignTokens.parse("{\"a\": {\"$value\": 1, \"b\": {\"$value\": 2}}}"));
        assertThrows(IllegalArgumentException.class, () -> DesignTokens.parse("{\"a.b\": {\"$value\": 1}}"));
        assertThrows(IllegalArgumentException.class, () -> DesignTokens.parse("{\"a\": 1}"));
        assertThrows(IllegalArgumentException.class, () -> DesignTokens.parse("{\"a\": "));
    }

    @Test
    void replacesReferences() {
        Map<String, String> values = DesignTokens.values(DesignTokens.parse(BRAND));
        String html = "<p style=\"padding:${design:token.forms.title.padding}\">${design:token.font.body} ${design:token.nope}</p>";
        assertEquals("<p style=\"padding:12px\">&quot;Adobe Clean&quot;, sans-serif ${design:token.nope}</p>",
                DesignTokens.replace(html, values, com.touchuiplus.contexts.ContextValueFilter::escapeHtml));
        assertEquals("{\"f\":\"\\\"Adobe Clean\\\", sans-serif\"}",
                DesignTokens.replace("{\"f\":\"${design:token.font.body}\"}", values, com.touchuiplus.contexts.ContextValueFilter::escapeJson));
        assertTrue(DesignTokens.isReference(" ${design:token.color.link} "));
        assertFalse(DesignTokens.isReference("x ${design:token.color.link}"));
    }

    @Test
    void diffsTwoSets() {
        Map<String, DesignTokens.Token> before = DesignTokens.parse(BRAND);
        Map<String, DesignTokens.Token> after = DesignTokens.parse("{"
                + "\"color\": {\"$type\": \"color\", \"brand\": {\"primary\": {\"$value\": \"#ff0000\", \"$description\": \"Main brand colour\"}},"
                + "  \"link\": {\"$value\": \"{color.brand.primary}\"}},"
                + "\"forms\": {\"title\": {\"padding\": {\"$type\": \"dimension\", \"$value\": \"12px\"}}},"
                + "\"space\": {\"sm\": {\"$value\": \"4px\"}}"
                + "}");
        List<DesignTokens.Change> changes = DesignTokens.diff(before, after);
        assertEquals("color.brand.primary CHANGED [value]|color.link CHANGED [value]|space.sm ADDED []|color.overlay REMOVED []|"
                + "forms.title.gap REMOVED []|font.body REMOVED []|shadow.card REMOVED []",
                String.join("|", changes.stream().map(c -> c.path + " " + c.kind + " " + c.fields).toArray(String[]::new)));
    }

    @Test
    void storesLibrariesAndVersions() throws Exception {
        TokenStore.createLibrary(context.resourceResolver(), "brand", "Brand", "The brand", BRAND);
        TokenStore.Library lib = TokenStore.library(context.resourceResolver(), "brand");
        assertEquals("Brand", lib.title);
        assertEquals(1, lib.versions.size());
        assertEquals("import", lib.latest().source);
        assertEquals(7L, lib.latest().tokenCount);

        TokenStore.createVersion(context.resourceResolver(), "brand", "v1", null, null, "copied");
        TokenStore.createVersion(context.resourceResolver(), "brand", "v2", "{\"a\": {\"$value\": \"1px\"}}", "Imported", null);
        lib = TokenStore.library(context.resourceResolver(), "brand");
        assertEquals(Arrays.asList("v1", "v2", "v3"), Arrays.asList(lib.versions.stream().map(v -> v.name).toArray()));
        assertEquals("copy", lib.versions.get(1).source);
        assertEquals("v1", lib.versions.get(1).basedOn);
        assertEquals("v2", lib.versions.get(2).basedOn);
        assertEquals("Imported", lib.versions.get(2).title);
        assertEquals("v3", TokenStore.versionName(context.resourceResolver(), "brand", "latest"));

        // every version stays editable
        TokenStore.saveVersion(context.resourceResolver(), "brand", "v1", "{\"b\": {\"$value\": \"2px\"}}", "First", null);
        TokenStore.Version v1 = TokenStore.version(context.resourceResolver(), "brand", "v1");
        assertEquals("First", v1.title);
        assertEquals(Collections.singleton("b"), DesignTokens.parse(v1.tokens).keySet());

        assertThrows(IllegalArgumentException.class,
                () -> TokenStore.createLibrary(context.resourceResolver(), "brand", null, null, null));
        assertThrows(IllegalArgumentException.class,
                () -> TokenStore.createLibrary(context.resourceResolver(), "Bad Id", null, null, null));
        assertThrows(IllegalArgumentException.class,
                () -> TokenStore.saveVersion(context.resourceResolver(), "brand", "v1", "{\"x\": 1}", null, null));

        TokenStore.deleteVersion(context.resourceResolver(), "brand", "v3");
        assertEquals("v2", TokenStore.versionName(context.resourceResolver(), "brand", "latest"));
        TokenStore.deleteLibrary(context.resourceResolver(), "brand");
        assertNull(TokenStore.library(context.resourceResolver(), "brand"));
    }

    @Test
    void resolvesASitesTokens() throws Exception {
        context.create().resource("/conf/site", "jcr:primaryType", "sling:Folder", "jcr:title", "Site");
        context.create().resource("/conf/site/settings", "jcr:primaryType", "sling:Folder");
        context.create().page("/content/site");
        context.create().page("/content/site/en");
        context.resourceResolver().getResource("/content/site/jcr:content").adaptTo(org.apache.sling.api.resource.ModifiableValueMap.class)
                .put("cq:conf", "/conf/site");
        TokenStore.createLibrary(context.resourceResolver(), "brand", null, null, BRAND);
        TokenStore.createVersion(context.resourceResolver(), "brand", null, "{\"forms\": {\"title\": {\"padding\": {\"$value\": \"20px\"}}}}",
                null, null);

        assertEquals("/conf/site", com.touchuiplus.shared.SiteConf.confOf(context.resourceResolver(), "/content/site/en/jcr:content/root"));
        assertNull(com.touchuiplus.shared.SiteConf.confOf(context.resourceResolver(), "/content"));

        DesignTokenResolver resolver = new DesignTokenResolver();
        assertTrue(resolver.valuesForPath(context.resourceResolver(), "/content/site/en").isEmpty());

        SiteConfig.save(context.resourceResolver(), "/conf/site", "brand", "v1");
        ValueMap stored = context.resourceResolver().getResource("/conf/site/settings/twu-design-tokens").getValueMap();
        assertEquals("brand", stored.get("designTokenLibrary"));
        resolver.clear();
        assertEquals("12px", resolver.valuesForPath(context.resourceResolver(), "/content/site/en").get("forms.title.padding"));

        // as a value context
        DesignTokenContext tokens = new DesignTokenContext(resolver);
        assertTrue(tokens.isActive(context.resourceResolver(), "/content/site/en/jcr:content/root"));
        assertTrue(tokens.isActive(context.resourceResolver(), "/conf/site"));
        assertEquals("12px", tokens.lookup(context.resourceResolver(), "/content/site/en").value("token.forms.title.padding"));
        assertNull(tokens.lookup(context.resourceResolver(), "/content/site/en").value("forms.title.padding"));
        com.touchuiplus.contexts.ContextListing listing = tokens.list(context.resourceResolver(), "/content/site/en");
        assertEquals("brand v1", listing.source());
        assertEquals("token.forms.title.padding", listing.items().stream()
                .filter(i -> i.label().equals("forms.title.padding")).findFirst().get().key());
        assertFalse(tokens.isActive(context.resourceResolver(), "/content/other"));
        assertTrue(tokens.list(context.resourceResolver(), "/content/other").items().isEmpty());

        SiteConfig.save(context.resourceResolver(), "/conf/site", null, "latest");
        resolver.clear();
        assertEquals("20px", resolver.valuesForPath(context.resourceResolver(), "/content/site/en").get("forms.title.padding"));

        assertThrows(IllegalArgumentException.class, () -> SiteConfig.save(context.resourceResolver(), "/conf/site", "nope", null));
        assertThrows(IllegalArgumentException.class, () -> com.touchuiplus.shared.SiteConf.checkConf(context.resourceResolver(), "/conf/touch-widget-ui"));
        assertEquals("/conf/site", com.touchuiplus.shared.SiteConf.containers(context.resourceResolver()).get(0).get("path"));
    }

    @Test
    void readsTheOldPlaceUntilTheSiteIsSavedAgain() throws Exception {
        context.create().resource("/conf/old", "jcr:primaryType", "sling:Folder");
        context.create().resource("/conf/old/settings", "jcr:primaryType", "sling:Folder");
        context.create().resource("/conf/old/settings/touch-widget-ui", "designTokenLibrary", "brand", "designTokenVersion", "v1",
                "dialogSettings", true);
        TokenStore.createLibrary(context.resourceResolver(), "brand", null, null, BRAND);
        SiteConfig.Values old = SiteConfig.read(context.resourceResolver(), "/conf/old");
        assertEquals("brand", old.library);
        assertEquals("v1", old.version);

        // only the version changes: the library comes along, and the old properties go (not the dialog UI's)
        SiteConfig.Values now = SiteConfig.save(context.resourceResolver(), "/conf/old", null, "latest");
        assertEquals("brand", now.library);
        assertEquals("latest", now.version);
        ValueMap legacy = context.resourceResolver().getResource("/conf/old/settings/touch-widget-ui").getValueMap();
        assertFalse(legacy.containsKey("designTokenLibrary"));
        assertTrue(legacy.get("dialogSettings", false));

        // none stays none
        assertFalse(SiteConfig.save(context.resourceResolver(), "/conf/old", "", null).hasLibrary());
        assertFalse(SiteConfig.read(context.resourceResolver(), "/conf/old").hasLibrary());
    }

    @Test
    void readsJson() {
        Object doc = JsonReader.parse("﻿ {\"a\": [1, 2.5, true, null, \"x\\u0041\\n\"], \"b\": {}}");
        assertEquals("{a=[1, 2.5, true, null, xA\n], b={}}", doc.toString());
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> JsonReader.parse("{\n  \"a\" 1}"));
        assertEquals("Invalid JSON at line 2, column 7: expected ':'", ex.getMessage());
        assertEquals("{\n  \"a\": [\n    {\n      \"b\": 1\n    }\n  ]\n}\n", TokenJson.pretty(JsonReader.parse("{\"a\":[{\"b\":1}]}")));
    }
}
