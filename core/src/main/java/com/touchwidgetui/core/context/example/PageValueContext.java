package com.touchwidgetui.core.context.example;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ValueMap;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.ConfigurationPolicy;

import com.day.cq.wcm.api.Page;
import com.day.cq.wcm.api.PageManager;
import com.touchwidgetui.core.context.ContextItem;
import com.touchwidgetui.core.context.ContextListing;
import com.touchwidgetui.core.context.ContextReferences;
import com.touchwidgetui.core.context.ValueContext;
import com.touchwidgetui.core.context.ValueLookup;

/**
 * An example value context, and the pattern to copy for your own: the properties of the page
 * the content is on.
 *
 * <p>Two kinds of keys:</p>
 * <pre>
 * ${page:title}  ${page:navTitle}  ${page:description}  ${page:name}  ${page:path}
 * ${page:language}  ${page:lastModified}            computed (group "Page")
 *
 * ${page:jcr:title}  ${page:onTime}  ${page:cq:tags}  ...
 *                                                   every field of the page's own dialog (Page
 *                                                   Properties), found by reading the dialog of the
 *                                                   page's component and its super types; grouped
 *                                                   by the dialog's tabs
 * </pre>
 *
 * <p>When rendering, any property path under the page's jcr:content can be read (the dialog is
 * only read for the menu, so visitors who cannot read /apps still get the values). A property the
 * page does not have is an empty value, so <code>|default:...</code> works. Dates are ISO-8601
 * (<code>|date:d MMM yyyy</code> formats them), multiple values are joined with ", ".</p>
 *
 * <p>Off by default: it only runs with an OSGi configuration (any, an empty one will do) for the
 * PID <code>com.touchwidgetui.core.context.example.PageValueContext</code>.</p>
 *
 * Three things make a context:
 * <ol>
 * <li>a namespace, title and icon (the menu shows them);</li>
 * <li>{@link #list}: what the menu offers for a piece of content;</li>
 * <li>{@link #lookup}: the values when the content is rendered. Here they are read from the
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
        return "Properties of the page the component is on, as its Page Properties dialog has them";
    }

    @Override
    public boolean isActive(ResourceResolver resolver, String path) {
        return page(resolver, path) != null;
    }

    @Override
    public ContextListing list(ResourceResolver resolver, String path) {
        Page page = page(resolver, path);
        if (page == null) {
            return ContextListing.empty("Page properties are filled in per page: there is no page here.");
        }
        List<ContextItem> items = new ArrayList<>();
        computed(page).forEach((key, value) -> items.add(ContextItem.of(key, value)
                .label(LABELS.getOrDefault(key, key)).type("lastModified".equals(key) ? "date" : "text").group("Page")));
        Resource content = page.getContentResource();
        for (DialogField f : dialogFields(resolver, content == null ? null : content.getResourceType())) {
            String value = property(content, f.key);
            items.add(ContextItem.of(f.key, value == null ? "" : value).label(f.label).type(f.type)
                    .group(f.group).description(f.key + (f.description.isEmpty() ? "" : " · " + f.description)));
        }
        return ContextListing.of(items).source(page.getPath());
    }

    @Override
    public ValueLookup lookup(ResourceResolver resolver, String path) {
        Page page = page(resolver, path);
        if (page == null) {
            return ValueLookup.NONE;
        }
        Map<String, String> computed = computed(page);
        Resource content = page.getContentResource();
        return key -> {
            if (computed.containsKey(key)) {
                return computed.get(key);
            }
            if (!isPropertyPath(key)) {
                return null;
            }
            String value = property(content, key);
            return value == null ? "" : value;
        };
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
        Resource r = resolver.getResource(path);
        String p = path;
        while (r == null && p.lastIndexOf('/') > 0) {
            p = p.substring(0, p.lastIndexOf('/'));
            r = resolver.getResource(p);
        }
        return pages == null || r == null ? null : pages.getContainingPage(r);
    }

    static Map<String, String> computed(Page page) {
        Map<String, String> out = new LinkedHashMap<>();
        String title = page.getTitle() == null ? page.getName() : page.getTitle();
        out.put("title", title);
        out.put("navTitle", page.getNavigationTitle() == null ? title : page.getNavigationTitle());
        out.put("description", page.getDescription() == null ? "" : page.getDescription());
        out.put("name", page.getName());
        out.put("path", page.getPath());
        out.put("language", page.getLanguage(false).toString());
        Calendar modified = page.getLastModified();
        if (modified != null) {
            out.put("lastModified", iso(modified));
        }
        return out;
    }

    // ------------------------------------------------------------------ properties

    /** A relative property path under jcr:content: no leading /, no . or .. segments. */
    static boolean isPropertyPath(String key) {
        if (key == null || key.isEmpty() || key.startsWith("/") || key.endsWith("/")
                || !ContextReferences.KEY.matcher(key).matches()) {
            return false;
        }
        for (String segment : key.split("/")) {
            if (segment.isEmpty() || ".".equals(segment) || "..".equals(segment)) {
                return false;
            }
        }
        return true;
    }

    /** A property of the page content as text (null: the page has none). */
    static String property(Resource content, String key) {
        if (content == null || !isPropertyPath(key)) {
            return null;
        }
        int slash = key.lastIndexOf('/');
        Resource holder = slash < 0 ? content : content.getChild(key.substring(0, slash));
        if (holder == null) {
            return null;
        }
        Object value = holder.getValueMap().get(slash < 0 ? key : key.substring(slash + 1));
        return text(value);
    }

    static String text(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Calendar) {
            return iso((Calendar) value);
        }
        if (value instanceof Date) {
            return DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(((Date) value).toInstant().atZone(ZoneId.systemDefault()));
        }
        if (value instanceof Object[]) {
            return Arrays.stream((Object[]) value).map(PageValueContext::text).filter(v -> v != null)
                    .collect(Collectors.joining(", "));
        }
        if (value.getClass().isArray()) {
            return null; // binaries and primitive arrays
        }
        if (value instanceof java.io.InputStream) {
            return null;
        }
        return String.valueOf(value);
    }

    /** ISO-8601 with the stored offset: 2026-12-06T23:02:05.971Z (what |date formats). */
    static String iso(Calendar c) {
        return DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(ZonedDateTime.ofInstant(c.toInstant(), c.getTimeZone().toZoneId()));
    }

    // ------------------------------------------------------------------ the page dialog

    static final class DialogField {
        final String key;
        final String label;
        final String type;
        final String group;
        final String description;

        DialogField(String key, String label, String type, String group, String description) {
            this.key = key;
            this.label = label;
            this.type = type;
            this.group = group;
            this.description = description;
        }
    }

    private static final String FORM = "granite/ui/components/coral/foundation/form/";
    private static final Set<String> SKIPPED = new HashSet<>(Arrays.asList(
            FORM + "hidden", FORM + "fileupload", "cq/gui/components/authoring/dialog/fileupload", FORM + "button"));
    private static final int MAX_DEPTH = 40;

    /**
     * The fields of a page component's dialog (Page Properties), in dialog order: the dialog as
     * the Sling Resource Merger serves it (/mnt/override, with the super types), or, when that is
     * not there, each dialog of the type hierarchy in turn. Includes are followed.
     */
    static List<DialogField> dialogFields(ResourceResolver resolver, String resourceType) {
        Map<String, DialogField> fields = new LinkedHashMap<>();
        if (resourceType == null) {
            return new ArrayList<>();
        }
        Set<String> seen = new HashSet<>();
        Resource component = resolver.getResource(resourceType);
        Resource merged = component == null ? null : resolver.getResource("/mnt/override" + component.getPath() + "/cq:dialog");
        if (merged != null) {
            walk(resolver, merged, "Page properties", fields, seen, 0);
        }
        // the type hierarchy: also what the merger leaves out, and all of it where there is no merger (tests)
        Set<String> types = new HashSet<>();
        for (String type = resourceType; type != null && types.add(type); ) {
            Resource c = resolver.getResource(type);
            if (c == null) {
                break;
            }
            Resource dialog = c.getChild("cq:dialog");
            if (dialog != null) {
                walk(resolver, dialog, "Page properties", fields, seen, 0);
            }
            type = c.getResourceSuperType();
        }
        return new ArrayList<>(fields.values());
    }

    private static void walk(ResourceResolver resolver, Resource node, String group, Map<String, DialogField> fields,
            Set<String> seen, int depth) {
        if (node == null || depth > MAX_DEPTH || !seen.add(node.getPath())) {
            return;
        }
        ValueMap props = node.getValueMap();
        String type = node.getResourceType();
        String title = props.get("jcr:title", String.class);
        Resource parent = node.getParent();
        // a tab: a child of a tabs container's items (an included tab has its title on what it includes)
        if (parent != null && parent.getParent() != null && parent.getParent().getResourceType().endsWith("/tabs")) {
            String included = props.get("path", String.class);
            Resource target = title == null && included != null && included.startsWith("/") ? resolver.getResource(included) : null;
            String tab = title != null ? title : target == null ? null : target.getValueMap().get("jcr:title", String.class);
            if (tab != null) {
                group = tab;
            }
        }
        String name = props.get("name", String.class);
        if (name != null && name.startsWith("./") && !SKIPPED.contains(type) && !name.contains("@")) {
            String key = name.substring(2);
            if (isPropertyPath(key) && !fields.containsKey(key)) {
                String label = props.get("fieldLabel", props.get("text", key));
                fields.put(key, new DialogField(key, label, fieldType(type), group,
                        props.get("fieldDescription", "")));
            }
        }
        // includes, and tabs that point at their fields
        String include = props.get("path", String.class);
        if (include != null && include.startsWith("/")) {
            walk(resolver, resolver.getResource(include), group, fields, seen, depth + 1);
        }
        for (Resource child : node.getChildren()) {
            if (!"datasource".equals(child.getName())) {
                walk(resolver, child, group, fields, seen, depth + 1);
            }
        }
    }

    static String fieldType(String resourceType) {
        String t = resourceType == null ? "" : resourceType.toLowerCase();
        if (t.endsWith("datepicker")) {
            return "date";
        }
        if (t.endsWith("checkbox") || t.endsWith("switch")) {
            return "boolean";
        }
        if (t.endsWith("numberfield")) {
            return "number";
        }
        if (t.endsWith("pathfield") || t.endsWith("pathbrowser")) {
            return "path";
        }
        if (t.endsWith("tagfield") || t.endsWith("tagspicker")) {
            return "tags";
        }
        if (t.endsWith("select") || t.endsWith("radiogroup")) {
            return "choice";
        }
        return "text";
    }
}
