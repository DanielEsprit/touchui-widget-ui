package com.touchwidgetui.core.servlets;

import java.io.IOException;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

import javax.servlet.Servlet;
import javax.servlet.http.HttpServletResponse;

import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.servlets.SlingSafeMethodsServlet;
import org.apache.sling.servlets.annotations.SlingServletPaths;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.touchwidgetui.core.context.ContextItem;
import com.touchwidgetui.core.context.ContextListing;
import com.touchwidgetui.core.context.ContextReferences;
import com.touchwidgetui.core.context.ValueContext;
import com.touchwidgetui.core.context.ValueContexts;
import com.touchwidgetui.core.context.ContextReference;
import com.touchwidgetui.core.context.ReferenceResolver;
import com.touchwidgetui.core.context.ValueLookup;
import com.touchwidgetui.core.context.ValueTransform;
import com.touchwidgetui.core.dialog.JsonWriter;

/**
 * The value contexts, for the "Insert value from context" menu and the values dialogs show in
 * fields that hold references.
 *
 * <pre>
 * GET /bin/touch-widget-ui/context.json[?path=/content/...]
 *     {"contexts": [{namespace, title, icon, description, active}]}     (active: only with path)
 * GET /bin/touch-widget-ui/context.json?namespace=design&amp;path=/content/...
 *     {namespace, title, source, empty, items: [{key, reference, value, label, type, description, group}]}
 * GET /bin/touch-widget-ui/context.json?path=/content/...&amp;ref=${design:token.a}&amp;ref=${page:title}
 *     {"values": {"${design:token.a}": "16px", ...}}                    (references without a value are left out)
 * </pre>
 *
 * The path is the content the values are for: a page or a resource under /content, or a
 * configuration under /conf. Everything runs with the requesting user's session.
 */
@Component(service = Servlet.class)
@SlingServletPaths(ContextServlet.PATH)
public class ContextServlet extends SlingSafeMethodsServlet {

    private static final long serialVersionUID = 1L;
    private static final Logger LOG = LoggerFactory.getLogger(ContextServlet.class);

    static final String PATH = "/bin/touch-widget-ui/context";

    @Reference
    private transient ValueContexts contexts;

    @Override
    protected void doGet(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        String path = request.getParameter("path");
        if (path != null && !path.startsWith("/content/") && !path.startsWith("/conf/")) {
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, "path must be under /content or /conf");
            return;
        }
        String namespace = request.getParameter("namespace");
        String[] refs = request.getParameterValues("ref");
        String body;
        if (refs != null) {
            body = values(contexts, resolver, path, refs);
        } else if (namespace != null) {
            ValueContext context = contexts.get(namespace);
            if (context == null) {
                response.sendError(HttpServletResponse.SC_NOT_FOUND, "No value context " + namespace);
                return;
            }
            body = listing(context, resolver, path);
        } else {
            body = list(contexts, resolver, path);
        }
        response.setContentType("application/json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setHeader("Cache-Control", "no-store");
        response.getWriter().write(body);
    }

    static String list(ValueContexts contexts, ResourceResolver resolver, String path) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject().name("contexts").beginArray();
        for (ValueContext c : contexts.all()) {
            json.beginObject()
                    .name("namespace").value(c.namespace())
                    .name("title").value(c.title())
                    .name("icon").value(c.icon())
                    .name("description").value(c.description());
            if (path != null) {
                json.name("active").value(active(c, resolver, path));
            }
            json.endObject();
        }
        json.endArray().name("transforms").beginArray();
        for (ValueTransform t : contexts.transforms().all()) {
            json.beginObject()
                    .name("name").value(t.name())
                    .name("title").value(t.title())
                    .name("argument").value(t.argument())
                    .name("description").value(t.description())
                    .endObject();
        }
        json.endArray().endObject();
        return out.toString();
    }

    private static boolean active(ValueContext c, ResourceResolver resolver, String path) {
        try {
            return c.isActive(resolver, path);
        } catch (RuntimeException ex) {
            LOG.warn("Value context {} failed for {}", c.namespace(), path, ex);
            return false;
        }
    }

    static String listing(ValueContext c, ResourceResolver resolver, String path) throws IOException {
        ContextListing listing;
        try {
            listing = c.list(resolver, path);
        } catch (RuntimeException ex) {
            LOG.warn("Value context {} failed for {}", c.namespace(), path, ex);
            listing = ContextListing.empty("These values could not be loaded.");
        }
        if (listing == null) {
            listing = ContextListing.empty("");
        }
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject()
                .name("namespace").value(c.namespace())
                .name("title").value(c.title())
                .name("source").value(listing.source())
                .name("empty").value(listing.emptyText())
                .name("items").beginArray();
        for (ContextItem i : listing.items()) {
            json.beginObject()
                    .name("key").value(i.key())
                    .name("reference").value(ContextReferences.reference(c.namespace(), i.key()))
                    .name("value").value(i.value())
                    .name("label").value(i.label())
                    .name("type").value(i.type())
                    .name("description").value(i.description())
                    .name("group").value(i.group())
                    .endObject();
        }
        json.endArray().endObject();
        return out.toString();
    }

    static String values(ValueContexts contexts, ResourceResolver resolver, String path, String[] refs) throws IOException {
        ReferenceResolver references = path == null ? null : contexts.references(resolver, path);
        Map<String, String> values = new LinkedHashMap<>();
        for (String ref : refs) {
            ContextReference parsed = ContextReferences.parse(ref);
            String value = parsed == null || references == null ? null : references.value(parsed);
            if (value != null) {
                values.put(ref.trim(), value);
            }
        }
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject().name("values").beginObject();
        for (Map.Entry<String, String> e : values.entrySet()) {
            json.name(e.getKey()).value(e.getValue());
        }
        json.endObject().endObject();
        return out.toString();
    }
}
