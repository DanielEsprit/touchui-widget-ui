package com.touchuiplus.projects;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ValueMap;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import com.touchuiplus.projects.servlets.ContentProjectsServlet;
import com.touchuiplus.shared.JsonReader;

import io.wcm.testing.mock.aem.junit5.AemContext;
import io.wcm.testing.mock.aem.junit5.AemContextExtension;

@ExtendWith(AemContextExtension.class)
class ContentProjectsTest {

    private static final String TEASER = "/content/site/home/jcr:content/root/teaser";
    private static final String OTHER = "/content/site/about/jcr:content/root/teaser";
    private static final String TITLE = "{\"name\":\"jcr:title\",\"label\":\"Title\",\"values\":{\"jcr:title\":{\"type\":\"String\",\"value\":\"Hello <b>\"}}}";
    private static final String LINKS = "{\"name\":\"links\",\"label\":\"Links\",\"values\":{\"links\":{\"type\":\"Node\",\"props\":{},\"nodes\":{"
            + "\"item0\":{\"type\":\"Node\",\"props\":{\"label\":{\"type\":\"String\",\"value\":\"One\"},\"url\":{\"type\":\"String\",\"value\":\"/content/site/home/x\"}},\"nodes\":{}}}}}}";
    private static final String COUNT = "{\"name\":\"count\",\"label\":\"Count\",\"values\":{\"count\":{\"type\":\"String\",\"value\":\"5\"}}}";
    private static final String GONE = "{\"name\":\"text\",\"label\":\"Text\",\"values\":{\"text\":null}}";

    private final AemContext context = new AemContext();
    private final ContentProjectsServlet servlet = new ContentProjectsServlet();

    @BeforeEach
    void setUp() {
        context.create().page("/content/site/home", "/t", "Home");
        context.create().page("/content/site/about", "/t", "About");
        context.create().resource("/content/site/home/jcr:content/root");
        context.create().resource("/content/site/about/jcr:content/root");
        context.create().resource(TEASER, "sling:resourceType", "site/components/teaser", "jcr:title", "Old", "count", 3L, "text", "bye");
        context.create().resource(OTHER, "sling:resourceType", "site/components/teaser", "count", 5L);
    }

    private static String entry(String path, String... fields) {
        return "{\"type\":\"site/components/teaser\",\"title\":\"Teaser\",\"path\":\"" + path + "\",\"origin\":\"http://a\",\"fields\":["
                + String.join(",", fields) + "]}";
    }

    private int status;

    @SuppressWarnings("unchecked")
    private Map<String, Object> call(boolean post, String... params) throws Exception {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < params.length; i += 2) {
            map.put(params[i], params[i + 1]);
        }
        context.request().setParameterMap(map);
        context.request().setMethod(post ? "POST" : "GET");
        context.response().reset();
        servlet.service(context.request(), context.response());
        status = context.response().getStatus();
        String body = context.response().getOutputAsString();
        return status == 200 ? JsonReader.parseObject(body) : Collections.emptyMap();
    }

    private Map<String, Object> post(String... params) throws Exception {
        return call(true, params);
    }

    private Map<String, Object> get(String... params) throws Exception {
        return call(false, params);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> at(Object list, int i) {
        return (Map<String, Object>) ((List<Object>) list).get(i);
    }

    private static int size(Object list) {
        return ((List<?>) list).size();
    }

    private ValueMap props(String path) {
        return context.resourceResolver().getResource(path).getValueMap();
    }

    private String entryId(Map<String, Object> project) {
        return (String) at(project.get("entries"), 0).get("id");
    }

    @Test
    void createsAProjectWithTheFirstComponent() throws Exception {
        Map<String, Object> p = post("action", "create", "title", "Spring Läunch!", "entry", entry(TEASER, TITLE));
        assertEquals(200, status);
        assertEquals("spring-launch", p.get("id"));
        Map<String, Object> e = at(p.get("entries"), 0);
        assertEquals("Home", e.get("pageTitle"));
        assertEquals("/content/site/home", e.get("page"));
        assertEquals("changed", ((Map<?, ?>) e.get("states")).get("jcr:title"));
        assertEquals("spring-launch-2", post("action", "create", "title", "Spring Launch").get("id"));
        assertEquals(2, size(get().get("projects")));
        assertTrue(props(ProjectStore.FOLDER).get("hidden", false));
    }

    @Test
    void addingAComponentAgainMergesItsFields() throws Exception {
        post("action", "create", "title", "P", "entry", entry(TEASER, TITLE));
        Map<String, Object> p = post("action", "add", "project", "p", "entry", entry(TEASER, COUNT, TITLE.replace("Hello", "Bye")));
        assertEquals(1, size(p.get("entries")));
        Object fields = at(p.get("entries"), 0).get("fields");
        assertEquals(2, size(fields));
        assertTrue(at(fields, 0).toString().contains("Bye"));

        p = post("action", "remove", "project", "p", "entry", entryId(p), "field", "count");
        assertEquals(1, size(at(p.get("entries"), 0).get("fields")));
        p = post("action", "remove", "project", "p", "entry", entryId(p), "field", "jcr:title");
        assertEquals(0, size(p.get("entries")));
    }

    @Test
    void previewComparesWithoutSaving() throws Exception {
        String id = entryId(post("action", "create", "title", "P", "entry", entry(TEASER, TITLE, LINKS, COUNT, GONE)));
        String items = "[{\"project\":\"p\",\"entry\":\"" + id + "\",\"target\":\"" + OTHER + "\"}]";
        Map<String, Object> item = at(post("action", "preview", "items", items).get("items"), 0);
        assertEquals("ready", item.get("status"));
        assertEquals("exact", item.get("match"));
        assertEquals("About", item.get("pageTitle"));
        assertEquals("added", at(item.get("fields"), 0).get("kind"));
        assertEquals("links/item0/label", at(at(item.get("fields"), 1).get("changes"), 0).get("name"));
        // text "5" is the number 5 there; and nothing to remove
        assertEquals("same", at(item.get("fields"), 2).get("kind"));
        assertEquals("same", at(item.get("fields"), 3).get("kind"));
        assertNull(props(OTHER).get("jcr:title"));

        items = items.replace(OTHER, TEASER);
        item = at(post("action", "preview", "items", items).get("items"), 0);
        assertEquals("changed", at(item.get("fields"), 0).get("kind"));
        assertEquals("removed", at(item.get("fields"), 3).get("kind"));
    }

    @Test
    void appliesTheChosenFieldsAndRemembersIt() throws Exception {
        String id = entryId(post("action", "create", "title", "P", "entry", entry(TEASER, TITLE, LINKS, COUNT, GONE)));
        String items = "[{\"project\":\"p\",\"entry\":\"" + id + "\",\"target\":\"" + OTHER + "\",\"names\":[\"links\",\"jcr:title\"]}]";
        Map<String, Object> done = at(post("action", "apply", "items", items, "versions", "false",
                "linksFrom", "/content/site/home", "linksTo", "/content/other/home").get("items"), 0);
        assertEquals(Boolean.TRUE, done.get("applied"));
        assertEquals("Hello <b>", props(OTHER).get("jcr:title"));
        assertEquals("/content/other/home/x", props(OTHER + "/links/item0").get("url"));
        assertEquals("site/components/teaser", props(OTHER).get("sling:resourceType"));
        assertFalse(context.resourceResolver().hasChanges());

        Map<String, Object> p = get("project", "p");
        assertEquals(OTHER, at(at(p.get("entries"), 0).get("applied"), 0).get("path"));
        assertEquals(2L, at(p.get("deployments"), 0).get("fields"));

        Map<?, ?> used = (Map<?, ?>) get("page", "/content/site/about").get("components");
        Map<String, Object> use = at(used.get(OTHER), 0);
        assertEquals("applied", use.get("role"));
        assertEquals("same", ((Map<?, ?>) use.get("fields")).get("jcr:title"));
        assertNull(((Map<?, ?>) use.get("fields")).get("count"));
        used = (Map<?, ?>) get("page", "/content/site/home").get("components");
        assertEquals("source", at(used.get(TEASER), 0).get("role"));
        assertEquals(1, used.size());
    }

    private String deploy(String target, String... fields) throws Exception {
        String id = entryId(post("action", "create", "title", "P", "entry", entry(TEASER, fields)));
        post("action", "apply", "create", "true", "items", "[{\"project\":\"p\",\"entry\":\"" + id + "\",\"target\":\"" + target + "\"}]");
        assertEquals(200, status);
        return latest();
    }

    private String latest() throws Exception {
        return (String) at(get("project", "p").get("deployments"), 0).get("id");
    }

    private Map<String, Object> rollback(String deployment, String names) throws Exception {
        return post("action", "rollback", "project", "p", "deployment", deployment, "items", "[{\"component\":\"c0\",\"names\":[" + names + "]}]");
    }

    @Test
    void rollsADeploymentBackAndForthExactly() throws Exception {
        context.create().resource(TEASER + "/links", "sling:resourceType", "site/list", "jcr:lastModifiedBy", "eve");
        context.create().resource(TEASER + "/links/old", "n", 7L, "url", "/x");
        String deep = "{\"name\":\"a/b/c\",\"label\":\"Deep\",\"values\":{\"a/b/c\":{\"type\":\"String\",\"value\":\"x\"}}}";
        String id = deploy(TEASER, TITLE, LINKS, COUNT, GONE, deep);
        assertEquals("x", props(TEASER + "/a/b").get("c"));

        Object fields = at(get("project", "p", "deployment", id).get("items"), 0).get("fields");
        assertEquals(5, size(fields));
        assertEquals("jcr:title", at(at(fields, 0).get("replaced"), 0).get("name"));
        assertTrue(at(at(fields, 0).get("changes"), 0).get("after").toString().contains("Old"));
        assertEquals(Boolean.FALSE, at(fields, 0).get("since"));

        assertEquals(Boolean.TRUE, at(rollback(id, "\"jcr:title\",\"links\",\"count\",\"text\",\"a/b/c\"").get("items"), 0).get("applied"));
        assertFalse(context.resourceResolver().hasChanges());
        assertEquals("Old", props(TEASER).get("jcr:title"));
        assertEquals(3L, props(TEASER).get("count"));
        assertEquals("bye", props(TEASER).get("text"));
        // also what is no value of the dialog
        assertEquals("site/list", props(TEASER + "/links").get("sling:resourceType"));
        assertEquals(7L, props(TEASER + "/links/old").get("n"));
        assertNull(context.resourceResolver().getResource(TEASER + "/links/item0"));
        assertNull(context.resourceResolver().getResource(TEASER + "/a"));
        Map<String, Object> p = get("project", "p");
        assertEquals(0, size(at(p.get("entries"), 0).get("applied")));
        assertEquals(Boolean.FALSE, ((Map<?, ?>) at(p.get("deployments"), 1).get("rolledBack")).get("partly"));
        assertEquals(id, at(p.get("deployments"), 0).get("rollbackOf"));

        rollback(latest(), "\"jcr:title\",\"links\",\"a/b/c\"");
        assertEquals("Hello <b>", props(TEASER).get("jcr:title"));
        assertEquals("One", props(TEASER + "/links/item0").get("label"));
        assertEquals("x", props(TEASER + "/a/b").get("c"));
        assertEquals(3L, props(TEASER).get("count"));
        p = get("project", "p");
        assertEquals(3, size(at(at(p.get("entries"), 0).get("applied"), 0).get("names")));
        assertNull(at(p.get("deployments"), 2).get("rolledBack"));
        assertEquals(Boolean.TRUE, ((Map<?, ?>) at(p.get("deployments"), 1).get("rolledBack")).get("partly"));
    }

    @Test
    void tellsWhatWasChangedAfterADeployment() throws Exception {
        String id = deploy(TEASER, TITLE, COUNT);
        ProjectStore.writable(context.resourceResolver().getResource(TEASER)).put("jcr:title", "Edited");
        Object fields = at(get("project", "p", "deployment", id).get("items"), 0).get("fields");
        assertEquals(Boolean.TRUE, at(fields, 0).get("since"));
        assertEquals(Boolean.FALSE, at(fields, 1).get("since"));
        rollback(id, "\"count\"");
        assertEquals("Edited", props(TEASER).get("jcr:title"));
        assertEquals(3L, props(TEASER).get("count"));
        rollback(id, "\"count\"");
        assertEquals(400, status);
        assertFalse(context.resourceResolver().hasChanges());
        rollback("d000000000000", "\"count\"");
        assertEquals(400, status);
        rollback("../../x", "\"count\"");
        assertEquals(400, status);
    }

    @Test
    void removesAComponentTheDeploymentMade() throws Exception {
        String target = OTHER + "_new";
        String id = deploy(target, TITLE, LINKS);
        Map<String, Object> item = at(get("project", "p", "deployment", id).get("items"), 0);
        assertEquals("removed", at(item.get("fields"), 0).get("kind"));
        assertEquals(Boolean.FALSE, at(item.get("fields"), 0).get("since"));
        rollback(id, "\":component\"");
        assertNull(context.resourceResolver().getResource(target));
        assertEquals("gone", at(get("project", "p", "deployment", id).get("items"), 0).get("status"));
        rollback(latest(), "\":component\"");
        assertEquals("site/components/teaser", props(target).get("sling:resourceType"));
        assertEquals("One", props(target + "/links/item0").get("label"));
        assertEquals("exists", at(get("project", "p", "deployment", (String) at(get("project", "p").get("deployments"), 1).get("id")).get("items"), 0).get("status"));
    }

    @Test
    void importingKeepsTheBackups() throws Exception {
        String id = deploy(TEASER, TITLE);
        get("project", "p", "download", "true");
        post("action", "import", "mode", "replace", "json", context.response().getOutputAsString());
        assertEquals(200, status);
        rollback(id, "\"jcr:title\"");
        assertEquals("Old", props(TEASER).get("jcr:title"));
    }

    @Test
    void createsAMissingComponentOnlyWhenAsked() throws Exception {
        String target = "/content/site/about/jcr:content/root/teaser_new";
        String items = "[{\"source\":" + entry(TEASER, COUNT, TITLE) + ",\"target\":\"" + target + "\"}]";
        Map<String, Object> done = at(post("action", "apply", "items", items).get("items"), 0);
        assertEquals("create", done.get("status"));
        assertEquals(Boolean.FALSE, done.get("applied"));
        assertNull(context.resourceResolver().getResource(target));

        post("action", "apply", "items", items, "create", "true");
        assertEquals("site/components/teaser", props(target).get("sling:resourceType"));
        assertEquals("Hello <b>", props(target).get("jcr:title"));

        assertEquals("noPage", at(post("action", "preview", "items", items.replace("/about/", "/none/")).get("items"), 0).get("status"));
        assertEquals("noContainer", at(post("action", "preview", "items", items.replace("root/teaser_new", "x/y")).get("items"), 0).get("status"));
    }

    @Test
    void refusesWhatIsNotAComponentOrAProperty() throws Exception {
        String items = "[{\"source\":" + entry(TEASER, TITLE) + ",\"target\":\"%s\"}]";
        for (String path : new String[] { "/apps/x/jcr:content/a", "/content/site/home", "/content/a/jcr:content/../../../apps/x",
            "/content/touch-ui-plus/content-projects/jcr:content/x", "/content/a/jcr:content/x/" }) {
            post("action", "apply", "items", String.format(items, path), "create", "true");
            assertEquals(400, status, path);
        }
        for (String name : new String[] { "sling:resourceType", "../x", "/x", "a//b", "rep:policy/x", "a/jcr:primaryType", "x@Delete", "" }) {
            post("action", "create", "title", "P", "entry", entry(TEASER, TITLE.replace("{\"jcr:title\"", "{\"" + name + "\"")));
            assertEquals(400, status, name);
        }
        assertEquals(0, size(get().get("projects")));
    }

    @Test
    void searchesPropertiesComponentsAndPages() throws Exception {
        post("action", "create", "title", "One", "entry", entry(TEASER, TITLE, LINKS));
        post("action", "create", "title", "Two", "entry", entry(OTHER, COUNT));
        assertEquals(2, size(get("entries", "true").get("entries")));
        assertEquals(1, size(get("entries", "true", "q", "hello <b>").get("entries")));
        assertEquals(1, size(get("entries", "true", "q", "home teaser").get("entries")));
        assertEquals(1, size(get("entries", "true", "q", "count").get("entries")));
        assertEquals(1, size(get("entries", "true", "q", "teaser", "project", "two").get("entries")));
        assertEquals(0, size(get("entries", "true", "q", "nothing").get("entries")));
        assertEquals(2, size(get("entries", "true", "type", "other/components/teaser").get("entries")));
        assertEquals(0, size(get("entries", "true", "type", "site/components/text").get("entries")));
    }

    @Test
    void movesToAnotherServerAsAFile() throws Exception {
        post("action", "create", "title", "Spring", "description", "For May", "entry", entry(TEASER, TITLE, LINKS, GONE));
        get("project", "spring", "download", "true");
        String file = context.response().getOutputAsString();

        post("action", "import", "json", file);
        assertEquals(400, status);
        assertEquals("spring-2", post("action", "import", "json", file, "mode", "copy").get("id"));
        post("action", "delete", "project", "spring");
        Map<String, Object> p = post("action", "import", "json", file);
        assertEquals("spring", p.get("id"));
        assertEquals("For May", p.get("description"));
        assertEquals(3, size(at(p.get("entries"), 0).get("fields")));
        p = post("action", "import", "json", file, "mode", "replace");
        assertEquals(1, size(p.get("entries")));
        post("action", "import", "json", "{\"a\":1}");
        assertEquals(400, status);
    }

    @Test
    void refreshReadsThePageAgain() throws Exception {
        String id = entryId(post("action", "create", "title", "P", "entry", entry(TEASER, TITLE, COUNT)));
        Map<String, Object> e = at(post("action", "refresh", "project", "p", "entry", id).get("entries"), 0);
        assertTrue(at(e.get("fields"), 0).toString().contains("Old"));
        assertTrue(at(e.get("fields"), 1).toString().contains("type=Long"));
        assertEquals("same", ((Map<?, ?>) e.get("states")).get("jcr:title"));
    }

    @Test
    void keepsTheTypesOfWhatIsThere() throws Exception {
        Resource r = context.create().resource("/content/site/home/jcr:content/root/types",
                "flag", true, "list", new String[] { "a" }, "n", 2.5d);
        Values.write(r, "n", Values.fit(json("{\"type\":\"String\",\"value\":\"4\"}"), Values.read(r, "n")));
        Values.write(r, "list", Values.fit(json("{\"type\":\"String\",\"value\":\"b\"}"), Values.read(r, "list")));
        Values.write(r, "flag", Values.fit(json("{\"type\":\"String\",\"value\":\"yes\"}"), Values.read(r, "flag")));
        Values.write(r, "sub/date", json("{\"type\":\"Date\",\"value\":\"2026-05-01T10:00:00.000+02:00\"}"));
        assertEquals(4d, r.getValueMap().get("n"));
        assertArrayEquals(new String[] { "b" }, (String[]) r.getValueMap().get("list"));
        assertEquals("yes", r.getValueMap().get("flag"));
        assertTrue(Values.same(Values.read(r, "sub/date"), json("{\"type\":\"Date\",\"value\":\"2026-05-01T08:00:00.000Z\"}")));
        Values.write(r, "sub", null);
        assertNull(r.getChild("sub"));
    }

    private static Map<String, Object> json(String text) {
        return Values.normalize(JsonReader.parse(text));
    }
}
