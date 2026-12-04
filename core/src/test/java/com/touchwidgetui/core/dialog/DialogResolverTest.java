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
}
