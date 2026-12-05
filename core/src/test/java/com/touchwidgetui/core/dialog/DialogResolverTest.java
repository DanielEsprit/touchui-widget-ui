package com.touchwidgetui.core.dialog;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.StringWriter;
import java.util.ArrayList;
import java.util.List;

import org.apache.sling.api.resource.Resource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import io.wcm.testing.mock.aem.junit5.AemContext;
import io.wcm.testing.mock.aem.junit5.AemContextExtension;

@ExtendWith(AemContextExtension.class)
class DialogResolverTest {

    private final AemContext context = new AemContext();

    /** Decides literal "simple" conditions, runs one known datasource, resolves includes by path. */
    private final DialogEvaluator fake = new DialogEvaluator() {
        @Override
        public Boolean isRendered(Resource component) {
            Resource condition = DialogResolver.conditionOf(component);
            String expression = condition.getValueMap().get("expression", String.class);
            return expression == null ? null : Boolean.valueOf(expression);
        }

        @Override
        public List<Resource> dataSource(Resource datasource, Resource component) {
            if (!"test/datasource/languages".equals(datasource.getResourceType())) {
                return null;
            }
            List<Resource> items = new ArrayList<>();
            context.resourceResolver().getResource("/apps/lib/languages").getChildren().forEach(items::add);
            return items;
        }

        @Override
        public Resource includeTarget(Resource include, String path) {
            return context.resourceResolver().getResource(path);
        }
    };

    private JsonObject dialog;
    private JsonObject items;

    @BeforeEach
    void setUp() throws Exception {
        context.load().json("/dialog-resolver/apps.json", "/apps");
        StringWriter out = new StringWriter();
        new DialogResolver(fake).write(context.resourceResolver().getResource("/apps/x/cq:dialog"), null, out);
        dialog = JsonParser.parseString(out.toString()).getAsJsonObject();
        items = dialog.getAsJsonObject("content").getAsJsonObject("items");
    }

    @Test
    void keepsDialogProperties() {
        assertEquals("Teaser", dialog.get("jcr:title").getAsString());
        assertEquals(2, dialog.getAsJsonArray("extraClientlibs").size());
        assertTrue(dialog.get("twu:resolved").getAsBoolean());
    }

    @Test
    void dropsPassedConditionsAndFailedNodes() {
        assertTrue(items.has("shown"));
        assertFalse(items.getAsJsonObject("shown").has("granite:rendercondition"));
        assertFalse(items.has("hidden"));
    }

    @Test
    void leavesUndecidedConditionsForTheClient() {
        JsonObject condition = items.getAsJsonObject("undecided").getAsJsonObject("granite:rendercondition");
        assertEquals("my/custom/condition", condition.get("sling:resourceType").getAsString());
    }

    @Test
    void leavesOutHideOnEdit() {
        assertFalse(items.has("editOnly"));
    }

    @Test
    void inlinesIncludesWithTheirRealPath() {
        JsonObject shared = items.getAsJsonObject("shared");
        assertEquals("/apps/lib/shared", shared.get("twu:path").getAsString());
        assertEquals("granite/ui/components/coral/foundation/well", shared.get("sling:resourceType").getAsString());
        assertEquals("./inner", shared.getAsJsonObject("items").getAsJsonObject("inner").get("name").getAsString());
        assertFalse(items.has("missing"));
    }

    @Test
    void inlinesTheOlderFoundationInclude() {
        JsonObject legacy = items.getAsJsonObject("legacy");
        assertEquals("/apps/lib/shared", legacy.get("twu:path").getAsString());
        assertEquals("granite/ui/components/coral/foundation/container", legacy.get("sling:resourceType").getAsString());
    }

    @Test
    void appliesAcsCommonsParametersAndNamespace() {
        JsonObject cta = items.getAsJsonObject("cta");
        assertEquals("/apps/lib/param", cta.get("twu:path").getAsString());
        JsonObject text = cta.getAsJsonObject("items").getAsJsonObject("text");
        assertEquals("./cta/text", text.get("name").getAsString());
        assertEquals("Button text", text.get("fieldLabel").getAsString());
        assertTrue(text.get("required").getAsJsonPrimitive().isBoolean());
        assertTrue(text.get("required").getAsBoolean());
        assertEquals("Fallback", text.get("emptyText").getAsString());

        // nested include: path from a parameter, namespaces stack, parameters inherited
        JsonObject nested = cta.getAsJsonObject("items").getAsJsonObject("nested");
        assertEquals("/apps/lib/param-inner", nested.get("twu:path").getAsString());
        assertEquals("./cta/inner/url", nested.get("name").getAsString());
        assertEquals("Button", nested.get("fieldLabel").getAsString());
    }

    @Test
    void usesPlaceholderDefaultsWithoutParameters() {
        JsonObject text = items.getAsJsonObject("cta2").getAsJsonObject("items").getAsJsonObject("text");
        assertEquals("./text", text.get("name").getAsString());
        assertEquals("Link text", text.get("fieldLabel").getAsString());
        assertFalse(text.get("required").getAsBoolean());
        JsonObject nested = items.getAsJsonObject("cta2").getAsJsonObject("items").getAsJsonObject("nested");
        assertEquals("./inner/url", nested.get("name").getAsString());
        assertEquals("URL", nested.get("fieldLabel").getAsString());
    }

    @Test
    void expandsDatasourcesIntoItems() {
        JsonObject language = items.getAsJsonObject("language");
        assertFalse(language.has("datasource"));
        JsonObject options = language.getAsJsonObject("items");
        assertEquals(2, options.size());
        assertEquals("fr", options.getAsJsonObject("item1").get("value").getAsString());
        assertEquals("French", options.getAsJsonObject("item1").get("text").getAsString());
    }

    @Test
    void leavesDatasourcesItCannotRun() {
        assertTrue(items.getAsJsonObject("broken").has("datasource"));
    }

    @Test
    void writesPropertyTypes() {
        JsonObject flags = items.getAsJsonObject("flags");
        assertTrue(flags.get("checked").getAsBoolean());
        assertEquals(5, flags.get("max").getAsInt());
        assertEquals("b", flags.getAsJsonArray("values").get(1).getAsString());
        assertEquals("Quote \" and <tag>", flags.get("text").getAsString());
    }

    @Test
    void writesRichTooltipNodeInPlaceOfTheProperty() {
        JsonObject tip = items.getAsJsonObject("tipped").getAsJsonObject("fieldDescription");
        assertEquals("Page title", tip.get("title").getAsString());
        assertEquals("Shown as the H1.", tip.get("description").getAsString());
        assertEquals("/apps/lib/help.png", tip.get("image").getAsString());
        assertEquals("/apps/lib/help.png", tip.get("imageSrc").getAsString());
        assertEquals("Where it shows", tip.get("imageAlt").getAsString());
        assertEquals("Style guide", tip.get("ctaLabel").getAsString());
        assertEquals("/content/site/guide#title", tip.get("ctaLink").getAsString());
        assertEquals("_blank", tip.get("ctaTarget").getAsString());
        assertTrue(tip.get("twu:tooltip").getAsBoolean());
        assertFalse(tip.has("jcr:primaryType"));
        assertFalse(tip.has("empty"));
    }

    @Test
    void tooltipLinksToPagesGetHtml() {
        context.create().resource("/content/site/guide");
        assertEquals("/content/site/guide.html#t", RichTooltip.href(context.resourceResolver(), "/content/site/guide#t"));
        assertEquals("/content/missing", RichTooltip.href(context.resourceResolver(), "/content/missing"));
        assertEquals("https://x.org/a", RichTooltip.href(context.resourceResolver(), "https://x.org/a"));
        assertEquals("/content/dam/a.pdf", RichTooltip.href(context.resourceResolver(), "/content/dam/a.pdf"));
    }

    @Test
    void writesRichTooltipsOfOptions() {
        JsonObject options = items.getAsJsonObject("choice").getAsJsonObject("items");
        JsonObject tip = options.getAsJsonObject("hero").getAsJsonObject("fieldDescription");
        assertEquals("Hero layout", tip.get("title").getAsString());
        assertEquals("Full-width image with the title on top.", tip.get("description").getAsString());
        assertEquals("https://example.org/hero", tip.get("ctaHref").getAsString());
        assertTrue(tip.get("twu:tooltip").getAsBoolean());
        assertEquals("Just the text.", options.getAsJsonObject("plain").get("fieldDescription").getAsString());
    }

    @Test
    void addsTheImageOfRichOptions() {
        JsonObject plain = items.getAsJsonObject("choice").getAsJsonObject("items").getAsJsonObject("plain");
        assertEquals("A simple layout", plain.get("description").getAsString());
        assertEquals("/apps/lib/plain.png", plain.get("imageSrc").getAsString());
        assertEquals("New", plain.get("badge").getAsString());
        assertFalse(items.getAsJsonObject("choice").getAsJsonObject("items").getAsJsonObject("hero").has("imageSrc"));
    }

    @Test
    void optionImagesUseTheDamThumbnail() {
        context.create().resource("/content/dam/a.png/jcr:content/renditions/cq5dam.thumbnail.140.100.png");
        assertEquals("/content/dam/a.png/_jcr_content/renditions/cq5dam.thumbnail.140.100.png",
                RichTooltip.rendition(context.resourceResolver(), "/content/dam/a.png", RichTooltip.THUMBNAIL_RENDITION));
    }
}
