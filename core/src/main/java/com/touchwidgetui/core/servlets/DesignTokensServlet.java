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
import org.osgi.service.component.annotations.Reference;

import com.touchwidgetui.core.dialog.JsonReader;
import com.touchwidgetui.core.dialog.JsonWriter;
import com.touchwidgetui.core.settings.SettingsStore;
import com.touchwidgetui.core.tokens.DesignTokenResolver;
import com.touchwidgetui.core.tokens.DesignTokens;
import com.touchwidgetui.core.tokens.SiteConfig;
import com.touchwidgetui.core.tokens.TokenStore;

/**
 * Design token libraries (Tools &gt; Touch X Widget - UI &gt; Design Tokens) and the sites using them.
 *
 * <pre>
 * GET  /bin/touch-widget-ui/design-tokens.json                          the libraries and their versions
 * GET  ...design-tokens.json?library=brand&amp;version=v2                   a version: its tokens (DTCG) and the flattened list
 *      (add download=true for the DTCG file as an attachment)
 * GET  ...design-tokens.json?path=/content/site/en                      the tokens a page uses (its site's library and version)
 * GET  ...design-tokens.json?conf=/conf/site                            the tokens a configuration uses
 * GET  ...design-tokens.json?from=brand@v1&amp;to=other@latest              compare two versions of any libraries
 * POST ...design-tokens.json  action=createLibrary   id, title, description, [tokens]
 *                             action=updateLibrary   library, title, description
 *                             action=createVersion   library, from (copy that version) or tokens (import), title, description
 *                             action=saveVersion     library, version, [tokens], [title], [description]
 *                             action=previewImport   library, version (to compare with), tokens: the changes, nothing saved
 *                             action=deleteVersion   library, version
 *                             action=deleteLibrary   library
 *
 * GET  /bin/touch-widget-ui/site.json                                   the configuration containers
 * GET  /bin/touch-widget-ui/site.json?conf=/conf/site                   a site's Touch X Widget - UI configuration
 * POST /bin/touch-widget-ui/site.json  conf, designTokenLibrary, designTokenVersion, dialogSettings
 * </pre>
 *
 * Everything runs with the requesting user's session.
 */
@Component(service = Servlet.class)
@SlingServletPaths({ DesignTokensServlet.TOKENS_PATH, DesignTokensServlet.SITE_PATH })
public class DesignTokensServlet extends SlingAllMethodsServlet {

    private static final long serialVersionUID = 1L;

    static final String TOKENS_PATH = "/bin/touch-widget-ui/design-tokens";
    static final String SITE_PATH = "/bin/touch-widget-ui/site";

    @Reference
    private transient DesignTokenResolver cache;

    @Override
    protected void doGet(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        try {
            if (SITE_PATH.equals(request.getRequestPathInfo().getResourcePath())) {
                String conf = request.getParameter("conf");
                send(response, conf == null || conf.isEmpty() ? containers(resolver) : site(resolver, conf));
                return;
            }
            String library = request.getParameter("library");
            String path = request.getParameter("path");
            String conf = request.getParameter("conf");
            String from = request.getParameter("from");
            if (from != null && request.getParameter("to") != null) {
                send(response, compare(resolver, from, request.getParameter("to")));
            } else if (library != null) {
                TokenStore.Version v = TokenStore.version(resolver, library, request.getParameter("version"));
                if (v == null) {
                    response.sendError(HttpServletResponse.SC_NOT_FOUND, "No such library or version");
                    return;
                }
                if ("true".equals(request.getParameter("download"))) {
                    response.setHeader("Content-Disposition", "attachment; filename=\"" + library + "-" + v.name + ".tokens.json\"");
                    response.setContentType("application/json");
                    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                    response.getWriter().write(v.tokens);
                    return;
                }
                send(response, version(resolver, v));
            } else if (path != null || conf != null) {
                SiteConfig.Values site = path != null ? SiteConfig.forPath(resolver, path) : SiteConfig.read(resolver, conf);
                send(response, siteTokens(resolver, site));
            } else {
                send(response, libraries(resolver));
            }
        } catch (IllegalArgumentException ex) {
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
        }
    }

    @Override
    protected void doPost(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        try {
            String body;
            if (SITE_PATH.equals(request.getRequestPathInfo().getResourcePath())) {
                String conf = request.getParameter("conf");
                String dialogSettings = request.getParameter("dialogSettings");
                SiteConfig.save(resolver, conf, request.getParameter("designTokenLibrary"), request.getParameter("designTokenVersion"),
                        dialogSettings == null ? null : Boolean.valueOf(dialogSettings));
                body = site(resolver, conf);
            } else {
                body = action(request, resolver);
            }
            if (cache != null) {
                cache.clear();
            }
            send(response, body);
        } catch (IllegalArgumentException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
        } catch (PersistenceException | RuntimeException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Cannot save: " + ex.getMessage());
        }
    }

    private static String action(SlingHttpServletRequest request, ResourceResolver resolver) throws IOException {
        String action = request.getParameter("action");
        String library = request.getParameter("library");
        String version = request.getParameter("version");
        String tokens = request.getParameter("tokens");
        String title = request.getParameter("title");
        String description = request.getParameter("description");
        if ("createLibrary".equals(action)) {
            TokenStore.Library lib = TokenStore.createLibrary(resolver, request.getParameter("id"), title, description, tokens);
            return version(resolver, TokenStore.version(resolver, lib.id, TokenStore.LATEST));
        }
        if ("updateLibrary".equals(action)) {
            TokenStore.updateLibrary(resolver, library, title, description);
            return libraries(resolver);
        }
        if ("createVersion".equals(action)) {
            TokenStore.Version v = TokenStore.createVersion(resolver, library, request.getParameter("from"), tokens, title, description);
            return version(resolver, TokenStore.version(resolver, library, v.name));
        }
        if ("saveVersion".equals(action)) {
            TokenStore.saveVersion(resolver, library, version, tokens, title, description);
            return version(resolver, TokenStore.version(resolver, library, version));
        }
        if ("previewImport".equals(action)) {
            Map<String, DesignTokens.Token> after = DesignTokens.parse(TokenStore.normalize(tokens));
            TokenStore.Version base = TokenStore.version(resolver, library, version);
            Map<String, DesignTokens.Token> before = base == null ? DesignTokens.parse("{}") : DesignTokens.parse(base.tokens);
            return changes(base == null ? null : label(base), "import", before, after);
        }
        if ("deleteVersion".equals(action)) {
            TokenStore.deleteVersion(resolver, library, version);
            return libraries(resolver);
        }
        if ("deleteLibrary".equals(action)) {
            TokenStore.deleteLibrary(resolver, library);
            return libraries(resolver);
        }
        throw new IllegalArgumentException("Unknown action: " + action);
    }

    // ------------------------------------------------------------------ JSON

    static String libraries(ResourceResolver resolver) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject().name("root").value(TokenStore.ROOT).name("libraries").beginArray();
        for (TokenStore.Library lib : TokenStore.libraries(resolver)) {
            writeLibrary(json, lib);
        }
        json.endArray().endObject();
        return out.toString();
    }

    private static void writeLibrary(JsonWriter json, TokenStore.Library lib) throws IOException {
        json.beginObject()
                .name("id").value(lib.id)
                .name("title").value(lib.title)
                .name("description").value(lib.description)
                .name("latest").value(lib.latest() == null ? null : lib.latest().name)
                .name("versions").beginArray();
        for (TokenStore.Version v : lib.versions) {
            writeVersionInfo(json, v);
        }
        json.endArray().endObject();
    }

    private static void writeVersionInfo(JsonWriter json, TokenStore.Version v) throws IOException {
        json.beginObject()
                .name("name").value(v.name)
                .name("number").value(v.number)
                .name("title").value(v.title)
                .name("description").value(v.description)
                .name("source").value(v.source)
                .name("basedOn").value(v.basedOn)
                .name("tokenCount").value(v.tokenCount)
                .name("created").value(v.created)
                .name("createdBy").value(v.createdBy)
                .name("modified").value(v.modified)
                .name("modifiedBy").value(v.modifiedBy)
                .endObject();
    }

    static String version(ResourceResolver resolver, TokenStore.Version v) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject();
        TokenStore.Library lib = TokenStore.library(resolver, v.library);
        json.name("library");
        writeLibrary(json, lib);
        json.name("version");
        writeVersionInfo(json, v);
        json.name("tokens").value(JsonReader.parse(v.tokens));
        json.name("items");
        writeItems(json, DesignTokens.parse(v.tokens));
        json.endObject();
        return out.toString();
    }

    private static void writeItems(JsonWriter json, Map<String, DesignTokens.Token> tokens) throws IOException {
        json.beginArray();
        for (DesignTokens.Token t : tokens.values()) {
            writeToken(json, t);
        }
        json.endArray();
    }

    private static void writeToken(JsonWriter json, DesignTokens.Token t) throws IOException {
        if (t == null) {
            json.value(null);
            return;
        }
        json.beginObject()
                .name("path").value(t.path)
                .name("type").value(t.type)
                .name("value").value(t.value)
                .name("raw").value(t.raw)
                .name("alias").value(t.alias)
                .name("description").value(t.description)
                .name("reference").value(t.reference())
                .endObject();
    }

    /** The tokens of a site (empty items when it has no library). */
    static String siteTokens(ResourceResolver resolver, SiteConfig.Values site) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject();
        TokenStore.Version v = site == null || !site.hasLibrary() ? null : TokenStore.version(resolver, site.library, site.version);
        json.name("conf").value(site == null ? null : site.conf);
        json.name("library").value(site == null ? null : site.library);
        json.name("requestedVersion").value(site == null ? null : site.version);
        if (v != null) {
            TokenStore.Library lib = TokenStore.library(resolver, v.library);
            json.name("libraryTitle").value(lib.title);
            json.name("version");
            writeVersionInfo(json, v);
            json.name("items");
            writeItems(json, DesignTokens.parse(v.tokens));
        } else {
            json.name("items").beginArray().endArray();
        }
        json.endObject();
        return out.toString();
    }

    /** "brand@v2" or "brand" (latest) */
    static String compare(ResourceResolver resolver, String from, String to) throws IOException {
        TokenStore.Version a = parseRef(resolver, from);
        TokenStore.Version b = parseRef(resolver, to);
        return changes(label(a), label(b), DesignTokens.parse(a.tokens), DesignTokens.parse(b.tokens));
    }

    private static TokenStore.Version parseRef(ResourceResolver resolver, String ref) {
        int at = ref.indexOf('@');
        String library = at < 0 ? ref : ref.substring(0, at);
        String version = at < 0 ? TokenStore.LATEST : ref.substring(at + 1);
        TokenStore.Version v = TokenStore.version(resolver, library, version);
        if (v == null) {
            throw new IllegalArgumentException("No design tokens " + ref);
        }
        return v;
    }

    private static String label(TokenStore.Version v) {
        return v.library + "@" + v.name;
    }

    static String changes(String from, String to, Map<String, DesignTokens.Token> before, Map<String, DesignTokens.Token> after)
            throws IOException {
        List<DesignTokens.Change> changes = DesignTokens.diff(before, after);
        int added = 0;
        int removed = 0;
        int changed = 0;
        for (DesignTokens.Change c : changes) {
            if (c.kind == DesignTokens.Change.Kind.ADDED) {
                added++;
            } else if (c.kind == DesignTokens.Change.Kind.REMOVED) {
                removed++;
            } else {
                changed++;
            }
        }
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject()
                .name("from").value(from)
                .name("to").value(to)
                .name("summary").beginObject()
                .name("added").value(added)
                .name("removed").value(removed)
                .name("changed").value(changed)
                .name("unchanged").value(after.size() - added - changed)
                .name("before").value(before.size())
                .name("after").value(after.size())
                .endObject()
                .name("changes").beginArray();
        for (DesignTokens.Change c : changes) {
            json.beginObject()
                    .name("path").value(c.path)
                    .name("kind").value(c.kind.name().toLowerCase())
                    .name("fields").value(c.fields)
                    .name("before");
            writeToken(json, c.before);
            json.name("after");
            writeToken(json, c.after);
            json.endObject();
        }
        json.endArray().endObject();
        return out.toString();
    }

    static String containers(ResourceResolver resolver) throws IOException {
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject().name("containers").beginArray();
        for (Map<String, String> c : SiteConfig.containers(resolver)) {
            SiteConfig.Values v = SiteConfig.read(resolver, c.get("path"));
            json.beginObject()
                    .name("path").value(c.get("path"))
                    .name("title").value(c.get("title"))
                    .name("designTokenLibrary").value(v.library)
                    .name("designTokenVersion").value(v.version)
                    .name("dialogSettings").value(v.dialogSettings)
                    .name("ownDialogSettings").value(SettingsStore.exists(resolver, v.dialogSettingsPath()))
                    .endObject();
        }
        json.endArray().endObject();
        return out.toString();
    }

    static String site(ResourceResolver resolver, String conf) throws IOException {
        SiteConfig.checkConf(resolver, conf);
        SiteConfig.Values v = SiteConfig.read(resolver, conf);
        StringWriter out = new StringWriter();
        JsonWriter json = new JsonWriter(out).beginObject()
                .name("conf").value(v.conf)
                .name("title").value(resolver.getResource(conf).getValueMap().get("jcr:title", conf))
                .name("designTokenLibrary").value(v.library)
                .name("designTokenVersion").value(v.version)
                .name("dialogSettings").value(v.dialogSettings)
                .name("ownDialogSettings").value(SettingsStore.exists(resolver, v.dialogSettingsPath()))
                .name("libraries").beginArray();
        for (TokenStore.Library lib : TokenStore.libraries(resolver)) {
            writeLibrary(json, lib);
        }
        json.endArray().endObject();
        return out.toString();
    }

    private static void send(SlingHttpServletResponse response, String body) throws IOException {
        response.setContentType("application/json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setHeader("Cache-Control", "private, no-store");
        response.getWriter().write(body);
    }
}
