package com.touchuiplus.core.servlets;

import java.io.IOException;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import javax.servlet.Servlet;
import javax.servlet.http.HttpServletResponse;

import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.servlets.SlingAllMethodsServlet;
import org.apache.sling.servlets.annotations.SlingServletPaths;
import org.osgi.service.component.annotations.Component;

import com.touchuiplus.core.settings.ComponentIndex;
import com.touchuiplus.core.settings.DialogDesigns;
import com.touchuiplus.core.settings.DialogDesigns.Design;
import com.touchuiplus.core.settings.Settings;
import com.touchuiplus.core.settings.SiteSettings;
import com.touchuiplus.shared.JsonWriter;
import com.touchuiplus.shared.SiteConf;

/**
 * The dialog designs (Tools &gt; Touch UI + Plus &gt; Dialog Designs) and which site uses which.
 *
 * <pre>
 * GET  /bin/touch-widget-ui/designs.json                  the designs, and the configurations that use each
 * POST /bin/touch-widget-ui/designs.json                  action=create, title | action=rename, design, title | action=delete, design
 * GET  /bin/touch-widget-ui/config.json?design=brand      a design's settings + the editor rules (groups resolved to types)
 * POST /bin/touch-widget-ui/config.json?design=brand      save: one form parameter per setting; reset=true puts them all back to the default
 * GET  /bin/touch-widget-ui/config.json?path=/content/x   the settings a page uses: those of its site's design, or none (the
 *                                                         built-in design). Value references in them are left for the page
 *                                                         editor to resolve
 * GET  /bin/touch-widget-ui/site.json                     the configuration containers, and the design each has chosen
 * GET  /bin/touch-widget-ui/site.json?conf=/conf/site     the same for one, with the designs to choose from
 * POST /bin/touch-widget-ui/site.json                     conf, dialogDesign (empty: none of its own)
 * GET  /bin/touch-widget-ui/components.json               the components under /apps, with their groups
 * </pre>
 *
 * Everything runs with the requesting user's session: reading needs read access to
 * /conf/touch-widget-ui, saving needs write access there (403 otherwise).
 */
@Component(service = Servlet.class)
@SlingServletPaths({ SettingsServlet.CONFIG_PATH, SettingsServlet.DESIGNS_PATH, SettingsServlet.COMPONENTS_PATH, SettingsServlet.SITE_PATH })
public class SettingsServlet extends SlingAllMethodsServlet {

    private static final long serialVersionUID = 1L;

    static final String CONFIG_PATH = "/bin/touch-widget-ui/config";
    static final String DESIGNS_PATH = "/bin/touch-widget-ui/designs";
    static final String COMPONENTS_PATH = "/bin/touch-widget-ui/components";
    static final String SITE_PATH = "/bin/touch-widget-ui/site";

    @Override
    protected void doGet(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        try {
            switch (request.getRequestPathInfo().getResourcePath()) {
                case COMPONENTS_PATH:
                    send(response, components(ComponentIndex.list(resolver)));
                    break;
                case DESIGNS_PATH:
                    send(response, designs(resolver));
                    break;
                case SITE_PATH:
                    String conf = request.getParameter("conf");
                    send(response, conf == null || conf.isEmpty() ? sites(resolver) : site(resolver, conf));
                    break;
                default:
                    String design = request.getParameter("design");
                    send(response, design == null || design.isEmpty()
                            ? configForPath(resolver, request.getParameter("path")) : config(resolver, design));
            }
        } catch (IllegalArgumentException ex) {
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
        }
    }

    @Override
    protected void doPost(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        String design = request.getParameter("design");
        String body;
        try {
            switch (request.getRequestPathInfo().getResourcePath()) {
                case SITE_PATH:
                    String conf = request.getParameter("conf");
                    if (request.getParameter("dialogDesign") == null) {
                        throw new IllegalArgumentException("dialogDesign is missing");
                    }
                    SiteSettings.choose(resolver, conf, request.getParameter("dialogDesign"));
                    body = site(resolver, conf);
                    break;
                case DESIGNS_PATH:
                    body = changeDesigns(resolver, String.valueOf(request.getParameter("action")), design, request.getParameter("title"));
                    break;
                case CONFIG_PATH:
                    if ("true".equals(request.getParameter("reset"))) {
                        DialogDesigns.reset(resolver, design);
                    } else {
                        DialogDesigns.save(resolver, design, request.getParameterMap());
                    }
                    body = config(resolver, design);
                    break;
                default:
                    response.sendError(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
                    return;
            }
        } catch (IllegalArgumentException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
            return;
        } catch (PersistenceException | RuntimeException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Cannot save: " + ex.getMessage());
            return;
        }
        send(response, body);
    }

    private static String changeDesigns(ResourceResolver resolver, String action, String design, String title) throws IOException {
        switch (action) {
            case "create":
                return config(resolver, DialogDesigns.create(resolver, title).id);
            case "rename":
                DialogDesigns.rename(resolver, design, title);
                return config(resolver, design);
            case "delete":
                DialogDesigns.delete(resolver, design);
                return designs(resolver);
            default:
                throw new IllegalArgumentException("Unknown action: " + action);
        }
    }

    /** A design with its settings, for the console. */
    static String config(ResourceResolver resolver, String id) throws IOException {
        Design design = DialogDesigns.get(resolver, id);
        if (design == null) {
            throw new IllegalArgumentException("No dialog design \"" + id + "\"");
        }
        return write(resolver, design);
    }

    /** The settings a page uses (for the page editor). */
    static String configForPath(ResourceResolver resolver, String path) throws IOException {
        return write(resolver, SiteSettings.forPath(resolver, path));
    }

    /** @param design null: the built-in design (nothing stored, the browser has the defaults) */
    private static String write(ResourceResolver resolver, Design design) throws IOException {
        Map<String, Object> settings = design == null ? Settings.read(null) : DialogDesigns.settings(resolver, design.id);
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject();
        if (design != null) {
            json.name("path").value(design.path());
            json.name("design");
            writeDesign(json, resolver, design);
        }
        json.name("settings").beginObject();
        for (Map.Entry<String, Object> e : settings.entrySet()) {
            json.name(e.getKey()).value(e.getValue());
        }
        json.endObject();
        json.name("editor").beginObject();
        for (Map.Entry<String, List<String>> e : DialogDesigns.editorRules(resolver, settings).entrySet()) {
            json.name(e.getKey()).value(e.getValue());
        }
        json.endObject().endObject();
        return out.toString();
    }

    static String designs(ResourceResolver resolver) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject().name("designs").beginArray();
        for (Design d : DialogDesigns.list(resolver)) {
            writeDesign(json, resolver, d);
        }
        json.endArray().endObject();
        return out.toString();
    }

    private static void writeDesign(JsonWriter json, ResourceResolver resolver, Design d) throws IOException {
        json.beginObject()
                .name("id").value(d.id)
                .name("title").value(d.title)
                .name("modified").value(d.modified == null ? null : d.modified.toInstant().toString())
                .name("modifiedBy").value(d.modifiedBy)
                .name("usedBy").beginArray();
        for (Map<String, String> c : SiteSettings.using(resolver, d.id)) {
            json.beginObject().name("path").value(c.get("path")).name("title").value(c.get("title")).endObject();
        }
        json.endArray().endObject();
    }

    static String sites(ResourceResolver resolver) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject().name("containers").beginArray();
        for (Map<String, String> c : SiteConf.containers(resolver)) {
            json.beginObject()
                    .name("path").value(c.get("path"))
                    .name("title").value(c.get("title"))
                    .name("dialogDesign").value(SiteSettings.chosen(resolver, c.get("path")))
                    .endObject();
        }
        json.endArray().endObject();
        return out.toString();
    }

    static String site(ResourceResolver resolver, String conf) throws IOException {
        String title = SiteConf.checkConf(resolver, conf).getValueMap().get("jcr:title", conf);
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject()
                .name("path").value(conf)
                .name("title").value(title)
                .name("dialogDesign").value(SiteSettings.chosen(resolver, conf))
                .name("designs").beginArray();
        for (Design d : DialogDesigns.list(resolver)) {
            json.beginObject().name("id").value(d.id).name("title").value(d.title).endObject();
        }
        json.endArray().endObject();
        return out.toString();
    }

    static String components(List<ComponentIndex.Entry> components) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject().name("components").beginArray();
        for (ComponentIndex.Entry e : components) {
            json.beginObject()
                    .name("resourceType").value(e.resourceType)
                    .name("title").value(e.title)
                    .name("group").value(e.group)
                    .name("hasDialog").value(e.hasDialog)
                    .endObject();
        }
        json.endArray().name("groups").value(ComponentIndex.groups(components).keySet()).endObject();
        return out.toString();
    }

    private static void send(SlingHttpServletResponse response, String body) throws IOException {
        response.setContentType("application/json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setHeader("Cache-Control", "private, no-store");
        response.getWriter().write(body);
    }
}
