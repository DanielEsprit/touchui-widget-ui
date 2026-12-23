package com.touchuiplus.projects;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;

import com.day.cq.wcm.api.Page;
import com.day.cq.wcm.api.PageManager;
import com.day.cq.wcm.api.WCMException;

/** Applying copied fields to components: what would change, and the change itself. Both do the same comparison. */
public final class Targets {

    private static final String CONTENT = "/jcr:content";

    private Targets() {
    }

    /** Fields to apply to one component. */
    public static final class Item {
        public ProjectStore.Entry entry;
        public String target;
        /** The names of the fields to apply; null for all. */
        public List<String> names;
    }

    /** How to apply. */
    public static final class Options {
        /** Make components that are not on the target page. */
        public boolean create;
        /** Save a version of every page before it is changed. */
        public boolean versions;
        /** Links below this path are changed to the other one; null to leave them. */
        public String linksFrom;
        public String linksTo;
    }

    /**
     * The path of a component: in a page, an experience fragment or a template.
     *
     * @throws IllegalArgumentException for anything else
     */
    public static String checkPath(String path) {
        boolean allowed = path != null && (path.startsWith("/content/") && !path.startsWith(ProjectStore.FOLDER + "/")
                || path.matches("/conf/.+/settings/wcm/.+"));
        if (!allowed || !(path + "/").contains(CONTENT + "/") || path.endsWith("/") || path.matches(".*(?:/\\.{0,2}/|/\\.{1,2}$|[\\[\\]*|]).*")) {
            throw new IllegalArgumentException("Not the path of a component on a page: \"" + path + "\"");
        }
        return path;
    }

    public static String pageOf(String path) {
        return path.substring(0, (path + "/").indexOf(CONTENT + "/"));
    }

    /** exact: the same type; similar: related, or the same component of another site; different. */
    public static String match(ResourceResolver resolver, String source, String target) {
        if (source.equals(target)) {
            return "exact";
        }
        if (source.isEmpty() || target == null || target.isEmpty()) {
            return "different";
        }
        if (name(source).equals(name(target)) || supers(resolver, source).contains(target) || supers(resolver, target).contains(source)) {
            return "similar";
        }
        return "different";
    }

    private static String name(String type) {
        return type.substring(type.lastIndexOf('/') + 1);
    }

    private static Set<String> supers(ResourceResolver resolver, String type) {
        Set<String> out = new LinkedHashSet<>();
        for (String t = resolver.getParentResourceType(type); t != null && out.add(t);) {
            t = resolver.getParentResourceType(t);
        }
        return out;
    }

    // ------------------------------------------------------------------ comparing

    /**
     * What applying an item would do: target, page, pageTitle, status, match, fields (name, label, kind, changes).
     *
     * status: ready, create (the component is not there, its container is), noPage, noContainer, denied.
     * kind: added, changed, removed, same.
     */
    public static Map<String, Object> preview(ResourceResolver resolver, Item item, Options options) {
        Resource component = resolver.getResource(item.target);
        String page = pageOf(item.target);
        Page target = page(resolver, page);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("project", item.entry.project);
        out.put("entry", item.entry.id);
        out.put("title", item.entry.title);
        out.put("type", item.entry.type);
        out.put("source", item.entry.path);
        out.put("target", item.target);
        out.put("page", page);
        out.put("pageTitle", target == null ? "" : title(target));
        out.put("status", status(resolver, item.target, component, page));
        out.put("targetType", component == null ? item.entry.type : component.getResourceType());
        out.put("match", component == null ? "exact" : match(resolver, item.entry.type, component.getResourceType()));
        // the component's code may not be on this server
        out.put("knownType", resolver.getResource(item.entry.type) != null);
        List<Object> fields = new ArrayList<>();
        for (ProjectStore.Field f : item.entry.fields) {
            if (item.names == null || item.names.contains(f.name)) {
                fields.add(compare(component, f, options));
            }
        }
        out.put("fields", fields);
        return out;
    }

    private static Map<String, Object> compare(Resource component, ProjectStore.Field f, Options options) {
        List<Object> changes = new ArrayList<>();
        boolean had = false;
        boolean has = false;
        for (Map.Entry<String, Map<String, Object>> v : f.values.entrySet()) {
            Map<String, Object> before = Values.read(component, v.getKey());
            Map<String, Object> after = after(v.getValue(), before, options);
            had |= before != null;
            has |= after != null;
            for (Map<String, Object> change : Values.changes(before, after)) {
                String inner = (String) change.get("name");
                change.put("name", inner.isEmpty() ? v.getKey() : v.getKey() + "/" + inner);
                changes.add(change);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", f.name);
        out.put("label", f.label);
        out.put("kind", changes.isEmpty() ? "same" : !had ? "added" : !has ? "removed" : "changed");
        out.put("changes", changes);
        return out;
    }

    private static Map<String, Object> after(Map<String, Object> value, Map<String, Object> before, Options options) {
        Map<String, Object> after = Values.fit(value, before);
        return options.linksFrom == null ? after : Values.rewrite(after, options.linksFrom, options.linksTo);
    }

    private static String status(ResourceResolver resolver, String path, Resource component, String page) {
        if (component != null) {
            return may(resolver, path, Session.ACTION_SET_PROPERTY) ? "ready" : "denied";
        }
        if (resolver.getResource(page + CONTENT) == null) {
            return "noPage";
        }
        if (resolver.getResource(path.substring(0, path.lastIndexOf('/'))) == null) {
            return "noContainer";
        }
        return may(resolver, path, Session.ACTION_ADD_NODE) ? "create" : "denied";
    }

    static boolean may(ResourceResolver resolver, String path, String action) {
        Session session = resolver.adaptTo(Session.class);
        try {
            return session == null || session.hasPermission(path, action);
        } catch (RepositoryException | UnsupportedOperationException ex) {
            // decided when it is saved
            return true;
        }
    }

    static Page page(ResourceResolver resolver, String path) {
        PageManager pages = resolver.adaptTo(PageManager.class);
        return pages == null ? null : pages.getPage(path);
    }

    static String title(Page page) {
        return page.getTitle() == null ? page.getName() : page.getTitle();
    }

    // ------------------------------------------------------------------ applying

    /**
     * Apply items and commit them together: all of them are saved, or none. What an entry of a project replaces is kept
     * with the project (see {@link Deployments}).
     *
     * @return for each item its preview, taken before the change, with applied: true, or false when it was left out
     *         because of its status
     */
    public static List<Map<String, Object>> apply(ResourceResolver resolver, List<Item> items, Options options) throws PersistenceException {
        List<Map<String, Object>> results = new ArrayList<>();
        Set<String> changed = new LinkedHashSet<>();
        for (Item item : items) {
            Map<String, Object> result = preview(resolver, item, options);
            boolean fits = "ready".equals(result.get("status")) || options.create && "create".equals(result.get("status"));
            result.put("applied", fits);
            results.add(result);
            if (fits) {
                changed.add((String) result.get("page"));
            }
        }
        if (options.versions) {
            saveVersions(resolver, changed);
        }
        Calendar now = Calendar.getInstance();
        Map<String, Deployments.Backup> backups = new LinkedHashMap<>();
        for (int i = 0; i < items.size(); i++) {
            if (Boolean.TRUE.equals(results.get(i).get("applied"))) {
                Item item = items.get(i);
                String project = item.entry.id == null ? null : item.entry.project;
                if (project != null && !backups.containsKey(project)) {
                    backups.put(project, new Deployments.Backup(resolver, project));
                }
                write(resolver, item, options, now, backups.get(project));
            }
        }
        for (String page : changed) {
            touch(resolver.getResource(page + CONTENT), "cq:lastModified", resolver, now);
        }
        for (Deployments.Backup backup : backups.values()) {
            backup.finish(now, null);
        }
        resolver.commit();
        return results;
    }

    /** @param backup where to keep what is replaced, or null for copied values that are in no project */
    private static void write(ResourceResolver resolver, Item item, Options options, Calendar now, Deployments.Backup backup) throws PersistenceException {
        Resource component = resolver.getResource(item.target);
        Resource record = backup == null ? null : backup.component(item.entry.title, item.entry.type, item.target, item.entry.id);
        boolean create = component == null;
        if (create) {
            int slash = item.target.lastIndexOf('/');
            Map<String, Object> props = new LinkedHashMap<>();
            props.put("jcr:primaryType", "nt:unstructured");
            props.put("sling:resourceType", item.entry.type);
            props.put("jcr:created", now);
            props.put("jcr:createdBy", resolver.getUserID());
            component = resolver.create(resolver.getResource(item.target.substring(0, slash)), item.target.substring(slash + 1), props);
        }
        List<String> names = new ArrayList<>();
        for (ProjectStore.Field f : item.entry.fields) {
            if (item.names == null || item.names.contains(f.name)) {
                for (Map.Entry<String, Map<String, Object>> v : f.values.entrySet()) {
                    Map<String, Object> before = Values.read(component, v.getKey());
                    Map<String, Object> after = after(v.getValue(), before, options);
                    if (!Values.same(before, after)) {
                        Resource kept = record == null || create ? null : backup.value(record, f.name, f.label, component, v.getKey());
                        Values.write(component, v.getKey(), after);
                        if (kept != null) {
                            backup.changed(kept, component);
                        }
                    }
                }
                names.add(f.name);
            }
        }
        touch(component, "jcr:lastModified", resolver, now);
        if (record != null) {
            if (create) {
                backup.created(record, component);
            }
            backup.hints(record, ProjectStore.note(resolver, backup.project, item.entry.id, item.target, names, true), true);
            backup.count(names.size());
        }
    }

    static void touch(Resource r, String property, ResourceResolver resolver, Calendar now) throws PersistenceException {
        if (r != null) {
            ModifiableValueMap p = ProjectStore.writable(r);
            p.put(property, now);
            p.put(property + "By", String.valueOf(resolver.getUserID()));
        }
    }

    private static void saveVersions(ResourceResolver resolver, Set<String> pages) throws PersistenceException {
        PageManager manager = resolver.adaptTo(PageManager.class);
        for (String path : pages) {
            Page page = manager == null ? null : manager.getPage(path);
            if (page != null) {
                try {
                    manager.createRevision(page, null, "Before a content project was applied");
                } catch (WCMException ex) {
                    throw new PersistenceException("No version of " + path + " could be saved: " + ex.getMessage(), ex);
                }
            }
        }
    }
}
