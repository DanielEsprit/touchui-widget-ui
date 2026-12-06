package com.touchwidgetui.core.context.example;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.ConfigurationPolicy;

import com.day.cq.wcm.api.Page;
import com.day.cq.wcm.api.PageManager;
import com.touchwidgetui.core.context.ContextItem;
import com.touchwidgetui.core.context.ContextListing;
import com.touchwidgetui.core.context.ValueContext;
import com.touchwidgetui.core.context.ValueLookup;

/**
 * An example value context, and the pattern to copy for your own: the properties of the page
 * the content is on.
 *
 * <pre>
 * ${page:title}        the page title (or its name)          ${page:description}
 * ${page:navTitle}     the navigation title (or the title)   ${page:language}   e.g. en_US
 * ${page:name}         the node name                         ${page:path}       /content/site/en/about
 * ${page:lastModified} ISO date
 * </pre>
 *
 * Off by default: it only runs with an OSGi configuration (any, an empty one will do) for the PID
 * <code>com.touchwidgetui.core.context.example.PageValueContext</code>.
 *
 * Three things make a context:
 * <ol>
 * <li>a namespace, title and icon (the menu shows them);</li>
 * <li>{@link #list}: what the menu offers for a piece of content;</li>
 * <li>{@link #lookup}: the values when the content is rendered. Here they are computed from the
 *     page on every call; they are cheap, so there is no cache.</li>
 * </ol>
 */
@Component(service = ValueContext.class, configurationPolicy = ConfigurationPolicy.REQUIRE)
public class PageValueContext implements ValueContext {

    @Override
    public String namespace() {
        return "page";
    }

    @Override
    public String title() {
        return "Page properties";
    }

    @Override
    public String icon() {
        return "file";
    }

    @Override
    public String description() {
        return "Properties of the page the component is on";
    }

    @Override
    public boolean isActive(ResourceResolver resolver, String path) {
        return page(resolver, path) != null;
    }

    @Override
    public ContextListing list(ResourceResolver resolver, String path) {
        Map<String, String> values = values(page(resolver, path));
        if (values.isEmpty()) {
            return ContextListing.empty("Page properties are filled in per page: there is no page here.");
        }
        List<ContextItem> items = new ArrayList<>();
        values.forEach((key, value) -> items.add(ContextItem.of(key, value).label(LABELS.getOrDefault(key, key)).group("Page")));
        return ContextListing.of(items).source(values.get("path"));
    }

    @Override
    public ValueLookup lookup(ResourceResolver resolver, String path) {
        Map<String, String> values = values(page(resolver, path));
        return values.isEmpty() ? ValueLookup.NONE : values::get;
    }

    private static final Map<String, String> LABELS = new LinkedHashMap<>();

    static {
        LABELS.put("title", "Title");
        LABELS.put("navTitle", "Navigation title");
        LABELS.put("description", "Description");
        LABELS.put("name", "Name");
        LABELS.put("path", "Path");
        LABELS.put("language", "Language");
        LABELS.put("lastModified", "Last modified");
    }

    /** The page a content path is on (null for /conf paths, or outside pages). */
    static Page page(ResourceResolver resolver, String path) {
        if (path == null || !path.startsWith("/content/")) {
            return null;
        }
        PageManager pages = resolver.adaptTo(PageManager.class);
        // the content may not exist yet (a component whose dialog was never saved): its nearest ancestor
        org.apache.sling.api.resource.Resource r = resolver.getResource(path);
        String p = path;
        while (r == null && p.lastIndexOf('/') > 0) {
            p = p.substring(0, p.lastIndexOf('/'));
            r = resolver.getResource(p);
        }
        return pages == null || r == null ? null : pages.getContainingPage(r);
    }

    static Map<String, String> values(Page page) {
        Map<String, String> out = new LinkedHashMap<>();
        if (page == null) {
            return out;
        }
        String title = page.getTitle() == null ? page.getName() : page.getTitle();
        out.put("title", title);
        out.put("navTitle", page.getNavigationTitle() == null ? title : page.getNavigationTitle());
        out.put("description", page.getDescription() == null ? "" : page.getDescription());
        out.put("name", page.getName());
        out.put("path", page.getPath());
        out.put("language", page.getLanguage(false).toString());
        Calendar modified = page.getLastModified();
        if (modified != null) {
            out.put("lastModified", modified.toInstant().toString());
        }
        return out;
    }
}
