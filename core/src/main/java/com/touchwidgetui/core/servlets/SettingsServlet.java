package com.touchwidgetui.core.servlets;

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

import com.touchwidgetui.core.dialog.JsonWriter;
import com.touchwidgetui.core.settings.ComponentIndex;
import com.touchwidgetui.core.settings.SettingsStore;
import com.touchwidgetui.core.tokens.SiteConfig;

/**
 * The central settings of touch-widget-ui (Tools &gt; Touch X Widget - UI).
 *
 * <pre>
 * GET  /bin/touch-widget-ui/config.json                 the global settings + the editor rules (groups resolved to types)
 * GET  /bin/touch-widget-ui/config.json?conf=/conf/site a site's own settings (the global ones while it has none)
 * GET  /bin/touch-widget-ui/config.json?path=/content/x the settings a page uses: its site's when the site uses its
 *                                                       own (Configuration Browser), else the global ones. Design
 *                                                       value references in them are replaced (ContextValueFilter).
 * POST /bin/touch-widget-ui/config.json[?conf=...]      save: one form parameter per setting; reset=true deletes them all
 * GET  /bin/touch-widget-ui/components.json             the components under /apps, with their groups
 * </pre>
 *
 * Everything runs with the requesting user's session: reading needs read access to
 * /conf/touch-widget-ui, saving needs write access there (403 otherwise).
 */
@Component(service = Servlet.class)
@SlingServletPaths({ SettingsServlet.CONFIG_PATH, SettingsServlet.COMPONENTS_PATH })
public class SettingsServlet extends SlingAllMethodsServlet {

    private static final long serialVersionUID = 1L;

    static final String CONFIG_PATH = "/bin/touch-widget-ui/config";
    static final String COMPONENTS_PATH = "/bin/touch-widget-ui/components";

    @Override
    protected void doGet(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        if (COMPONENTS_PATH.equals(request.getRequestPathInfo().getResourcePath())) {
            send(response, components(ComponentIndex.list(resolver)));
        } else {
            String conf = request.getParameter("conf");
            String path = request.getParameter("path");
            try {
                if (conf != null && !conf.isEmpty()) {
                    SiteConfig.checkConf(resolver, conf);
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
        if (!CONFIG_PATH.equals(request.getRequestPathInfo().getResourcePath())) {
            response.sendError(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
            return;
        }
        ResourceResolver resolver = request.getResourceResolver();
        String conf = request.getParameter("conf");
        boolean site = conf != null && !conf.isEmpty();
        try {
            String target = site ? SiteConfig.read(resolver, SiteConfig.checkConf(resolver, conf).getPath()).dialogSettingsPath()
                    : SettingsStore.PATH;
            if ("true".equals(request.getParameter("reset"))) {
                SettingsStore.reset(resolver, target);
                if (site) {
                    SiteConfig.save(resolver, conf, null, null, Boolean.FALSE);
                }
            } else {
                SettingsStore.save(resolver, target, request.getParameterMap());
                if (site) {
                    // saving a site's own settings means the site uses them
                    SiteConfig.save(resolver, conf, null, null, Boolean.TRUE);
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
        SiteConfig.Values site = SiteConfig.read(resolver, conf);
        boolean own = SettingsStore.exists(resolver, site.dialogSettingsPath());
        // a site without settings of its own starts from the global ones
        Map<String, Object> settings = own ? SettingsStore.read(resolver, site.dialogSettingsPath()) : SettingsStore.read(resolver);
        return write(resolver, site.dialogSettingsPath(), settings, site, "site", own);
    }

    /** The settings a page uses (for the page editor). */
    static String configForPath(ResourceResolver resolver, String path) throws IOException {
        SiteConfig.Values site = SiteConfig.forPath(resolver, path);
        if (site != null && site.dialogSettings && SettingsStore.exists(resolver, site.dialogSettingsPath())) {
            return write(resolver, site.dialogSettingsPath(), SettingsStore.read(resolver, site.dialogSettingsPath()), site, "site", true);
        }
        return write(resolver, SettingsStore.PATH, SettingsStore.read(resolver), site, "global", true);
    }

    private static String write(ResourceResolver resolver, String path, Map<String, Object> settings, SiteConfig.Values site,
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
                    .name("dialogSettings").value(site.dialogSettings)
                    .name("designTokenLibrary").value(site.library)
                    .name("designTokenVersion").value(site.version)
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
