package com.touchwidgetui.core.context;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

import org.apache.sling.api.resource.ResourceResolver;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.touchwidgetui.core.context.example.PageValueContextAccess;
import com.touchwidgetui.core.servlets.ContextServletAccess;

import io.wcm.testing.mock.aem.junit5.AemContext;
import io.wcm.testing.mock.aem.junit5.AemContextExtension;

@ExtendWith(AemContextExtension.class)
class ValueContextsTest {

    private final AemContext context = new AemContext();

    /** A context with fixed values, active only under /content/site. */
    static ValueContext fixed(String namespace, String title, Map<String, String> values) {
        return new ValueContext() {
            @Override
            public String namespace() {
                return namespace;
            }

            @Override
            public String title() {
                return title;
            }

            @Override
            public boolean isActive(ResourceResolver resolver, String path) {
                return path.startsWith("/content/site");
            }

            @Override
            public ContextListing list(ResourceResolver resolver, String path) {
                return ContextListing.of(Arrays.asList(ContextItem.of("brand", values.get("brand")).label("Brand").group("Names")))
                        .source("fixed");
            }

            @Override
            public ValueLookup lookup(ResourceResolver resolver, String path) {
                return values::get;
            }
        };
    }

    @Test
    void parsesAndReplacesReferences() {
        assertEquals("${shop:price.eur}", ContextReferences.reference("shop", "price.eur"));
        assertThrows(IllegalArgumentException.class, () -> ContextReferences.reference("Shop", "x"));
        assertThrows(IllegalArgumentException.class, () -> ContextReferences.reference("shop", "a b"));
        assertTrue(ContextReferences.isReference(" ${design:token.a.b} "));
        assertFalse(ContextReferences.isReference("${design:token.a} x"));
        assertEquals(Arrays.asList("design", "shop"),
                Arrays.asList(ContextReferences.namespaces("${design:token.a} ${shop:x} ${design:b}").toArray()));

        Map<String, String> shop = new HashMap<>();
        shop.put("name", "Acme & Co");
        int[] asked = { 0 };
        String out = ContextReferences.replace("<b>${shop:name}</b> ${shop:name} ${shop:nope} ${other:x}", ns -> {
            asked[0]++;
            return "shop".equals(ns) ? shop::get : null;
        }, ContextValueFilter::escapeHtml);
        assertEquals("<b>Acme &amp; Co</b> Acme &amp; Co ${shop:nope} ${other:x}", out);
        assertEquals(2, asked[0]); // once per namespace
        assertEquals("plain", ContextReferences.replace("plain", ns -> { throw new AssertionError(); }, null));
    }

    @Test
    void registersContextsByNamespaceAndRanking() {
        ValueContexts contexts = new ValueContexts();
        ValueContext low = fixed("shop", "Shop", Collections.singletonMap("brand", "low"));
        ValueContext high = fixed("shop", "Shop (project)", Collections.singletonMap("brand", "high"));
        contexts.add(low, 0);
        contexts.add(high, 100);
        contexts.add(fixed("Bad Namespace", "x", Collections.emptyMap()), 0);
        assertEquals(high, contexts.get("shop"));
        assertEquals(1, contexts.all().size());
        assertNull(contexts.get("nope"));
        assertTrue(contexts.anyActive(context.resourceResolver(), "/content/site/en"));
        assertFalse(contexts.anyActive(context.resourceResolver(), "/content/other"));
        assertEquals("high", contexts.lookups(context.resourceResolver(), "/content/site").apply("shop").value("brand"));
        contexts.unbindContext(high);
        assertEquals(low, contexts.get("shop"));
    }

    @Test
    void choosesWhatTheFilterRewrites() {
        context.requestPathInfo().setResourcePath("/content/site/en");
        context.requestPathInfo().setExtension("html");
        ContextValueFilter.Target html = ContextValueFilter.target(context.request());
        assertEquals("/content/site/en", html.contentPath);
        assertFalse(html.json);

        context.requestPathInfo().setSelectorString("model");
        context.requestPathInfo().setExtension("json");
        assertTrue(ContextValueFilter.target(context.request()).json);

        context.requestPathInfo().setSelectorString("infinity");
        assertNull(ContextValueFilter.target(context.request()));

        context.requestPathInfo().setResourcePath("/bin/touch-widget-ui/config");
        context.requestPathInfo().setSelectorString(null);
        assertNull(ContextValueFilter.target(context.request()));
        context.request().setQueryString("path=/content/site/en");
        context.request().setParameterMap(Collections.singletonMap("path", (Object) "/content/site/en"));
        assertEquals("/content/site/en", ContextValueFilter.target(context.request()).contentPath);
    }

    @Test
    void servesContextsListingsAndValues() throws Exception {
        ValueContexts contexts = new ValueContexts();
        contexts.add(fixed("shop", "Shop", Collections.singletonMap("brand", "Acme")), 0);

        JsonObject list = JsonParser.parseString(ContextServletAccess.list(contexts, context.resourceResolver(), "/content/site/en"))
                .getAsJsonObject();
        JsonObject shop = list.getAsJsonArray("contexts").get(0).getAsJsonObject();
        assertEquals("shop", shop.get("namespace").getAsString());
        assertEquals("brackets", shop.get("icon").getAsString());
        assertTrue(shop.get("active").getAsBoolean());

        JsonObject listing = JsonParser.parseString(ContextServletAccess.listing(contexts.get("shop"), context.resourceResolver(), "/content/site"))
                .getAsJsonObject();
        JsonObject item = listing.getAsJsonArray("items").get(0).getAsJsonObject();
        assertEquals("${shop:brand}", item.get("reference").getAsString());
        assertEquals("Acme", item.get("value").getAsString());
        assertEquals("Names", item.get("group").getAsString());
        assertEquals("fixed", listing.get("source").getAsString());

        JsonObject values = JsonParser.parseString(ContextServletAccess.values(contexts, context.resourceResolver(), "/content/site",
                new String[] { "${shop:brand}", "${shop:nope}", "${other:x}", "not a reference" })).getAsJsonObject().getAsJsonObject("values");
        assertEquals("Acme", values.get("${shop:brand}").getAsString());
        assertEquals(1, values.size());
    }

    @Test
    void theExamplePageContextReadsThePage() {
        context.create().page("/content/site/en", "/conf/t", "jcr:title", "English", "jcr:description", "Hello");
        ValueContext page = PageValueContextAccess.create();
        assertEquals("page", page.namespace());
        assertTrue(page.isActive(context.resourceResolver(), "/content/site/en/jcr:content/root/title"));
        ValueLookup values = page.lookup(context.resourceResolver(), "/content/site/en/jcr:content/root/title");
        assertEquals("English", values.value("title"));
        assertEquals("Hello", values.value("description"));
        assertEquals("/content/site/en", values.value("path"));
        assertNull(values.value("nope"));
        assertFalse(page.isActive(context.resourceResolver(), "/conf/site"));
        assertTrue(page.list(context.resourceResolver(), "/conf/site").items().isEmpty());
        assertEquals("Title", page.list(context.resourceResolver(), "/content/site/en").items().get(0).label());
    }
}
