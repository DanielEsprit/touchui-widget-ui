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
import com.touchuiplus.core.settings.SettingsStore;
import com.touchuiplus.core.settings.SiteSettings;
import com.touchuiplus.shared.JsonWriter;
import com.touchuiplus.shared.SiteConf;

/**
 * The central settings of touch-widget-ui (Tools &gt; Touch X Widget - UI).
 *
 * <pre>
 * GET  /bin/touch-widget-ui/config.json                 the global settings + the editor rules (groups resolved to types)
 * GET  /bin/touch-widget-ui/config.json?conf=/conf/site a site's own settings (the global ones while it has none)
 * GET  /bin/touch-widget-ui/config.json?path=/content/x the settings a page uses: its site's when the site uses its
 *                                                       own (Configuration Browser), else the global ones. Value
 *                                                       references in them are left for the page editor to resolve
 * POST /bin/touch-widget-ui/config.json[?conf=...]      save: one form parameter per setting; reset=true deletes them all
 * GET  /bin/touch-widget-ui/site.json                   the configuration containers, and which have settings of their own
 * GET  /bin/touch-widget-ui/site.json?conf=/conf/site   the same for one
 * POST /bin/touch-widget-ui/site.json                   conf, dialogSettings (true or false): switch a site's own settings on or off
 * GET  /bin/touch-widget-ui/components.json             the components under /apps, with their groups
 * </pre>
 *
 * Everything runs with the requesting user's session: reading needs read access to
 * /conf/touch-widget-ui, saving needs write access there (403 otherwise).
 */
@Component(service = Servlet.class)
@SlingServletPaths({ SettingsServlet.CONFIG_PATH, SettingsServlet.COMPONENTS_PATH, SettingsServlet.SITE_PATH })
public class SettingsServlet extends SlingAllMethodsServlet {

    private static final long serialVersionUID = 1L;

    static final String CONFIG_PATH = "/bin/touch-widget-ui/config";
    static final String COMPONENTS_PATH = "/bin/touch-widget-ui/components";
    static final String SITE_PATH = "/bin/touch-widget-ui/site";

    @Override
    protected void doGet(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        if (COMPONENTS_PATH.equals(request.getRequestPathInfo().getResourcePath())) {
            send(response, components(ComponentIndex.list(resolver)));
        } else {
            String conf = request.getParameter("conf");
            String path = request.getParameter("path");
            try {
                if (SITE_PATH.equals(request.getRequestPathInfo().getResourcePath())) {
                    send(response, conf == null || conf.isEmpty() ? sites(resolver) : site(resolver, conf));
                } else if (conf != null && !conf.isEmpty()) {
                    SiteConf.checkConf(resolver, conf);
                    send(response, config(resolver, conf));
                } else if (path != null && !path.isEmpty()) {
                    send(response, configForPath(resolver, path));
                } else {
                    send(response, config(resolver, null));
                }
            } catch (IllegalArgumentException ex) {
                response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
            }
        }
    }

    @Override
    protected void doPost(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        boolean siteRequest = SITE_PATH.equals(request.getRequestPathInfo().getResourcePath());
        if (!siteRequest && !CONFIG_PATH.equals(request.getRequestPathInfo().getResourcePath())) {
            response.sendError(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
            return;
        }
        ResourceResolver resolver = request.getResourceResolver();
        String conf = request.getParameter("conf");
        boolean site = conf != null && !conf.isEmpty();
        try {
            if (siteRequest) {
                SiteSettings.enable(resolver, conf, Boolean.parseBoolean(request.getParameter("dialogSettings")));
                send(response, site(resolver, conf));
                return;
            }
            String target = site ? SiteSettings.read(resolver, SiteConf.checkConf(resolver, conf).getPath()).path() : SettingsStore.PATH;
            if ("true".equals(request.getParameter("reset"))) {
                SettingsStore.reset(resolver, target);
                if (site) {
                    SiteSettings.enable(resolver, conf, false);
                }
            } else {
                SettingsStore.save(resolver, target, request.getParameterMap());
                if (site) {
                    // saving a site's own settings means the site uses them
                    SiteSettings.enable(resolver, conf, true);
                }
            }
        } catch (IllegalArgumentException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
            return;
        } catch (PersistenceException | RuntimeException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Cannot save the settings: " + ex.getMessage());
            return;
        }
        send(response, config(resolver, site ? conf : null));
    }

    /** The settings for the console: the global ones (conf null), or a site's. */
    static String config(ResourceResolver resolver, String conf) throws IOException {
        if (conf == null) {
            return write(resolver, SettingsStore.PATH, SettingsStore.read(resolver), null, "global", true);
        }
        SiteSettings site = SiteSettings.read(resolver, conf);
        boolean own = site.exist(resolver);
        // a site without settings of its own starts from the global ones
        Map<String, Object> settings = own ? SettingsStore.read(resolver, site.path()) : SettingsStore.read(resolver);
        return write(resolver, site.path(), settings, site, "site", own);
    }

    /** The settings a page uses (for the page editor). */
    static String configForPath(ResourceResolver resolver, String path) throws IOException {
        SiteSettings site = SiteSettings.forPath(resolver, path);
        if (site != null && site.enabled && site.exist(resolver)) {
            return write(resolver, site.path(), SettingsStore.read(resolver, site.path()), site, "site", true);
        }
        return write(resolver, SettingsStore.PATH, SettingsStore.read(resolver), site, "global", true);
    }

    private static String write(ResourceResolver resolver, String path, Map<String, Object> settings, SiteSettings site,
                                String scope, boolean own) throws IOException {
        Map<String, List<String>> rules = SettingsStore.editorRules(resolver, settings);
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject();
        json.name("path").value(path);
        json.name("scope").value(scope);
        json.name("own").value(own);
        if (site != null) {
            json.name("conf").value(site.conf);
            json.name("site").beginObject()
                    .name("dialogSettings").value(site.enabled)
                    .endObject();
        }
        json.name("settings").beginObject();
        for (Map.Entry<String, Object> e : settings.entrySet()) {
            json.name(e.getKey()).value(e.getValue());
        }
        json.endObject();
        json.name("editor").beginObject();
        for (Map.Entry<String, List<String>> e : rules.entrySet()) {
            json.name(e.getKey()).value(e.getValue());
        }
        json.endObject().endObject();
        return out.toString();
    }

    static String sites(ResourceResolver resolver) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject().name("containers").beginArray();
        for (Map<String, String> c : SiteConf.containers(resolver)) {
            writeSite(json, resolver, c.get("path"), c.get("title"));
        }
        json.endArray().endObject();
        return out.toString();
    }

    static String site(ResourceResolver resolver, String conf) throws IOException {
        String title = SiteConf.checkConf(resolver, conf).getValueMap().get("jcr:title", conf);
        StringWriter out = new StringWriter();
        writeSite(new JsonWriter(out), resolver, conf, title);
        return out.toString();
    }

    private static void writeSite(JsonWriter json, ResourceResolver resolver, String conf, String title) throws IOException {
        SiteSettings site = SiteSettings.read(resolver, conf);
        json.beginObject()
                .name("path").value(conf)
                .name("title").value(title)
                .name("dialogSettings").value(site.enabled)
                .name("ownDialogSettings").value(site.exist(resolver))
                .endObject();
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
