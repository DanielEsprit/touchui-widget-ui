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
        assertEquals("", values.value("nope")); // a property the page does not have: empty
        assertNull(values.value("../x"));
        assertFalse(page.isActive(context.resourceResolver(), "/conf/site"));
        assertTrue(page.list(context.resourceResolver(), "/conf/site").items().isEmpty());
        assertEquals("Title", page.list(context.resourceResolver(), "/content/site/en").items().get(0).label());
    }

    @Test
    void parsesTransformChains() {
        ContextReference r = ContextReferences.parse(" ${page:lastModified|date:d MMM yyyy, HH:mm|upper} ");
        assertEquals("page", r.namespace());
        assertEquals("lastModified", r.key());
        assertEquals(2, r.transforms().size());
        assertEquals("date", r.transforms().get(0).name());
        assertEquals("d MMM yyyy, HH:mm", r.transforms().get(0).argument());
        assertNull(r.transforms().get(1).argument());
        assertEquals("${page:lastModified}", r.base());
        assertEquals("${page:lastModified|date:d MMM yyyy, HH:mm|upper}", r.toString());
        assertTrue(ContextReferences.isReference("${page:jcr:title|default:Untitled}"));
        assertFalse(ContextReferences.isReference("${page:a b}"));
        assertFalse(ContextReferences.isReference("${page:a|Upper}"));
        assertEquals("${a:b|prefix: - }", ContextReferences.reference("a", "b",
                Collections.singletonList(new TransformStep("prefix", " - "))));
        assertThrows(IllegalArgumentException.class, () -> new TransformStep("x", "a|b"));
    }

    @Test
    void transformsValues() {
        Map<String, String> v = new HashMap<>();
        v.put("when", "2026-12-06T23:02:05.971Z");
        v.put("day", "2026-03-01");
        v.put("name", "  acme ltd ");
        v.put("blank", "");
        v.put("long", "The quick brown fox jumps");
        java.util.function.Function<String, ValueLookup> lookups = ns -> "x".equals(ns) ? v::get : null;
        ValueTransforms transforms = new ValueTransforms();
        ReferenceResolver en = new ReferenceResolver(lookups, transforms, () -> new TransformContext(java.util.Locale.ENGLISH, null));
        assertEquals("6 Dec 2026", en.value("${x:when|date:d MMM yyyy}"));
        assertEquals("2026-12-06 23:02", en.value("${x:when|date:yyyy-MM-dd HH:mm}"));
        assertEquals("2026-03-01", en.value("${x:day|date:iso}"));
        assertEquals("March 1, 2026", en.value("${x:day|date:long}"));
        assertNull(en.value("${x:day|date:HH:mm}"), "a date has no time: the reference stays");
        assertNull(en.value("${x:name|date}"), "not a date");
        assertEquals("", en.value("${x:blank|date:iso}"));
        assertEquals("No date", en.value("${x:blank|date:iso|default:No date}"));
        assertEquals("ACME LTD", en.value("${x:name|trim|upper}"));
        assertEquals("Acme ltd", en.value("${x:name|trim|capitalize}"));
        assertEquals("The quick…", en.value("${x:long|truncate:10}"));
        assertNull(en.value("${x:long|truncate:ten}"));
        assertEquals("", en.value("${x:blank|prefix: - }"));
        assertEquals("by acme ltd!", en.value("${x:name|trim|prefix:by |suffix:!}"));
        assertNull(en.value("${x:name|nope}"), "an unknown transform: the reference stays");
        assertEquals("<b>6 Dec 2026</b> ${x:name|nope}", en.replace("<b>${x:when|date:d MMM yyyy}</b> ${x:name|nope}", null));

        // the page escaped the argument before the filter saw it: decoded, then the value escaped once
        assertEquals("&lt;none&gt; &amp; more", en.replace("${x:blank|default:&lt;none&gt; &amp; more}",
                ContextValueFilter::escapeHtml, ContextValueFilter::unescapeHtml));
        assertEquals("\\u003cnone\\u003e \\\"q\\\"", en.replace("${x:blank|default:\\u003Cnone\\u003E \\\"q\\\"}",
                ContextValueFilter::escapeJson, ContextValueFilter::unescapeJson));
        assertEquals("it's <b>", ContextValueFilter.unescapeHtml("it&#39;s &lt;b&#x3E;"));
        assertEquals("&unknown; &", ContextValueFilter.unescapeHtml("&unknown; &"));

        ReferenceResolver de = new ReferenceResolver(lookups, transforms, () -> new TransformContext(java.util.Locale.GERMAN, null));
        assertEquals("6. Dezember 2026", de.value("${x:when|date:d. MMMM yyyy}"));

        // a transform of your own, and one replacing a built-in
        transforms.add(new ValueTransform() {
            public String name() {
                return "reverse";
            }

            public String apply(String value, String argument, TransformContext context) {
                return new StringBuilder(value).reverse().toString();
            }
        }, 0);
        transforms.add(new ValueTransform() {
            public String name() {
                return "upper";
            }

            public String apply(String value, String argument, TransformContext context) {
                return "U:" + value;
            }
        }, 0);
        assertEquals("dtl…", en.value("${x:name|trim|lower|reverse|truncate:4}"));
        assertEquals("U:acme ltd", en.value("${x:name|trim|upper}"));
        assertTrue(transforms.all().stream().anyMatch(t -> "reverse".equals(t.name())));
        // the static replace has the built-in ones
        assertEquals("ACME", ContextReferences.replace("${x:name|trim|upper|truncate:4}", lookups, null).replace("…", ""));
    }

    @Test
    void theRegistryUsesThePagesLanguageAndServesTransforms() throws Exception {
        context.create().page("/content/site/de", "/conf/t", "jcr:title", "Deutsch", "jcr:language", "de");
        ValueContexts contexts = new ValueContexts();
        Map<String, String> v = Collections.singletonMap("when", "2026-12-06T10:00:00Z");
        contexts.add(fixed("shop", "Shop", v), 0);
        assertEquals("Dezember", contexts.references(context.resourceResolver(), "/content/site/de/jcr:content/x")
                .value("${shop:when|date:MMMM}"));
        assertEquals("December", contexts.references(context.resourceResolver(), "/conf/site").value("${shop:when|date:MMMM}"));

        JsonObject values = JsonParser.parseString(ContextServletAccess.values(contexts, context.resourceResolver(), "/content/site/de",
                new String[] { "${shop:when|date:yyyy}", "${shop:when|nope}" })).getAsJsonObject().getAsJsonObject("values");
        assertEquals("2026", values.get("${shop:when|date:yyyy}").getAsString());
        assertEquals(1, values.size());
        JsonObject list = JsonParser.parseString(ContextServletAccess.list(contexts, context.resourceResolver(), null)).getAsJsonObject();
        JsonObject date = list.getAsJsonArray("transforms").get(0).getAsJsonObject();
        assertEquals("date", date.get("name").getAsString());
        assertEquals("pattern", date.get("argument").getAsString());
    }

    @Test
    void thePageContextListsThePageDialogsFields() {
        String form = "granite/ui/components/coral/foundation/form/";
        context.create().resource("/apps/site/components/base", "jcr:title", "Base");
        context.create().resource("/apps/site/components/base/cq:dialog/content/items/tabs",
                "sling:resourceType", "granite/ui/components/coral/foundation/tabs");
        context.create().resource("/apps/site/components/base/cq:dialog/content/items/tabs/items/basic", "jcr:title", "Basic",
                "sling:resourceType", "granite/ui/components/coral/foundation/fixedcolumns");
        String basic = "/apps/site/components/base/cq:dialog/content/items/tabs/items/basic/items/column/items";
        context.create().resource(basic + "/title", "sling:resourceType", form + "textfield", "name", "./jcr:title", "fieldLabel", "Title");
        context.create().resource(basic + "/hint", "sling:resourceType", form + "hidden", "name", "./jcr:title@Delete");
        context.create().resource(basic + "/on", "sling:resourceType", form + "datepicker", "name", "./onTime", "fieldLabel", "On Time");
        context.create().resource(basic + "/seo", "sling:resourceType", "granite/ui/components/coral/foundation/include",
                "path", "/apps/site/shared/seo");
        context.create().resource("/apps/site/shared/seo/items/st", "sling:resourceType", form + "textfield",
                "name", "./seo/title", "fieldLabel", "SEO title");
        context.create().resource("/apps/site/components/page", "sling:resourceSuperType", "site/components/base");
        context.create().resource("/apps/site/components/page/cq:dialog/content/items/tabs",
                "sling:resourceType", "granite/ui/components/coral/foundation/tabs");
        context.create().resource("/apps/site/components/page/cq:dialog/content/items/tabs/items/social", "jcr:title", "Social");
        context.create().resource("/apps/site/components/page/cq:dialog/content/items/tabs/items/social/items/x",
                "sling:resourceType", form + "textfield", "name", "./socialTitle", "fieldLabel", "Social title");

        Map<String, Object> props = new HashMap<>();
        props.put("jcr:title", "English");
        props.put("sling:resourceType", "site/components/page");
        java.util.Calendar on = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC"));
        on.setTimeInMillis(1796598000000L);
        props.put("onTime", on);
        props.put("cq:tags", new String[] { "a:b", "a:c" });
        context.create().page("/content/site/en", "/conf/t", props);
        context.create().resource("/content/site/en/jcr:content/seo", "title", "Search me");

        ValueContext page = PageValueContextAccess.create();
        ContextListing listing = page.list(context.resourceResolver(), "/content/site/en");
        Map<String, ContextItem> byKey = new HashMap<>();
        listing.items().forEach(i -> byKey.put(i.key(), i));
        assertEquals("Page", byKey.get("title").group());
        assertEquals("date", byKey.get("lastModified") == null ? "date" : byKey.get("lastModified").type());
        assertEquals("English", byKey.get("jcr:title").value());
        assertEquals("Basic", byKey.get("jcr:title").group());
        assertEquals("date", byKey.get("onTime").type());
        assertEquals("On Time", byKey.get("onTime").label());
        assertEquals("2026-12-06T23:00:00Z", byKey.get("onTime").value());
        assertEquals("Search me", byKey.get("seo/title").value());
        assertEquals("Social", byKey.get("socialTitle").group());
        assertEquals("", byKey.get("socialTitle").value());
        assertFalse(byKey.containsKey("jcr:title@Delete"));

        ValueContexts contexts = new ValueContexts();
        contexts.add(page, 0);
        ReferenceResolver refs = contexts.references(context.resourceResolver(), "/content/site/en/jcr:content/root");
        assertEquals("6 Dec 2026", refs.value("${page:onTime|date:d MMM yyyy}"));
        assertEquals("a:b, a:c", refs.value("${page:cq:tags}"));
        assertEquals("No social title", refs.value("${page:socialTitle|default:No social title}"));
    }
}
