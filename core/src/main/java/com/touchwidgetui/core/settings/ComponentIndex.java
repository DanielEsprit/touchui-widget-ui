package com.touchwidgetui.core.settings;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ValueMap;

/**
 * The components a project defines (cq:Component nodes under /apps), with their component
 * groups. Used to turn group rules into resource types and to list components in the config UI.
 *
 * The tree is walked instead of queried: /apps is not indexed on every AEM deployment
 * (on AEM as a Cloud Service it is read-only and queries under it return nothing).
 */
public final class ComponentIndex {

    /** One component. */
    public static final class Entry {
        public final String resourceType;
        public final String title;
        public final String group;
        public final boolean hasDialog;

        Entry(String resourceType, String title, String group, boolean hasDialog) {
            this.resourceType = resourceType;
            this.title = title;
            this.group = group;
            this.hasDialog = hasDialog;
        }
    }

    static final String[] ROOTS = { "/apps" };
    static final int MAX_DEPTH = 10;
    /** Folders that never hold components. */
    private static final Set<String> SKIP = new HashSet<>(Arrays.asList(
            "clientlibs", "clientlib", "i18n", "install", "config", "templates", "jcr:content", "rep:policy"));

    private ComponentIndex() {
    }

    public static List<Entry> list(ResourceResolver resolver) {
        List<Entry> out = new ArrayList<>();
        for (String root : ROOTS) {
            Resource r = resolver.getResource(root);
            if (r != null) {
                walk(r, root.length() + 1, 0, out);
            }
        }
        out.sort(Comparator.comparing((Entry e) -> e.resourceType));
        return out;
    }

    /** Component group -&gt; resource types of the components in it. */
    public static Map<String, List<String>> groups(List<Entry> components) {
        Map<String, List<String>> groups = new TreeMap<>();
        for (Entry e : components) {
            if (e.group != null) {
                groups.computeIfAbsent(e.group, g -> new ArrayList<>()).add(e.resourceType);
            }
        }
        return groups;
    }

    private static void walk(Resource resource, int prefix, int depth, List<Entry> out) {
        for (Resource child : resource.getChildren()) {
            String name = child.getName();
            if (SKIP.contains(name) || name.startsWith("cq:") || name.startsWith("_cq_")) {
                continue;
            }
            ValueMap props = child.getValueMap();
            if ("cq:Component".equals(props.get("jcr:primaryType", String.class))) {
                String type = child.getPath().substring(prefix);
                String group = props.get("componentGroup", String.class);
                boolean hasDialog = child.getChild("cq:dialog") != null ||
                        props.get("sling:resourceSuperType", String.class) != null;
                out.add(new Entry(type, props.get("jcr:title", child.getName()),
                        group == null || group.trim().isEmpty() ? null : group.trim(), hasDialog));
            }
            if (depth < MAX_DEPTH) {
                walk(child, prefix, depth + 1, out);
            }
        }
    }

    /** For tests and the JSON output: a component as a map. */
    static Map<String, Object> toMap(Entry e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("resourceType", e.resourceType);
        m.put("title", e.title);
        m.put("group", e.group);
        m.put("hasDialog", e.hasDialog);
        return m;
    }
}
