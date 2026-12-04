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

/**
 * The central settings of touch-widget-ui (Tools &gt; Touch X Widget - UI).
 *
 * <pre>
 * GET  /bin/touch-widget-ui/config.json      stored settings + the editor rules (groups resolved to types)
 * POST /bin/touch-widget-ui/config.json      save: one form parameter per setting; reset=true deletes them all
 * GET  /bin/touch-widget-ui/components.json  the components under /apps, with their groups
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
            send(response, config(resolver));
        }
    }

    @Override
    protected void doPost(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        if (!CONFIG_PATH.equals(request.getRequestPathInfo().getResourcePath())) {
            response.sendError(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
            return;
        }
        ResourceResolver resolver = request.getResourceResolver();
        try {
            if ("true".equals(request.getParameter("reset"))) {
                SettingsStore.reset(resolver);
            } else {
                SettingsStore.save(resolver, request.getParameterMap());
            }
        } catch (IllegalArgumentException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
            return;
        } catch (PersistenceException | RuntimeException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Cannot save " + SettingsStore.PATH + ": " + ex.getMessage());
            return;
        }
        send(response, config(resolver));
    }

    static String config(ResourceResolver resolver) throws IOException {
        Map<String, Object> settings = SettingsStore.read(resolver);
        Map<String, List<String>> rules = SettingsStore.editorRules(resolver, settings);
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject();
        json.name("path").value(SettingsStore.PATH);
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
