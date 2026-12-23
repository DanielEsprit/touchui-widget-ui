package com.touchuiplus.projects;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;
import org.apache.sling.api.resource.ValueMap;

import com.day.cq.wcm.api.Page;
import com.touchuiplus.shared.JsonReader;

/**
 * What deployments replaced, kept with the project so that they can be rolled back:
 *
 * <pre>
 * spring-launch/backups/d1f0...           a deployment (its note in the project's "deployments" has the same id)
 *     c0                                  a component: componentTitle, componentType, targetPath, entry,
 *                                           state (fields, created, removed), hints and hintsAdded (see ProjectStore.note)
 *         v0                              a value that was changed: field, label, name, after (JSON), made
 *                                           old: the property as it was, or a copy of the node; missing when it was not set
 *         component                       of a component that was removed: a copy of it
 * </pre>
 *
 * A roll back is stored as a deployment itself, with what it replaced, so it can be rolled back too.
 */
public final class Deployments {

    /** The name of the "field" that stands for a whole component, which was created or removed. */
    static final String COMPONENT = ":component";

    private static final Pattern ID = Pattern.compile("d[0-9a-f]{12}");
    private static final String OLD = "old";
    private static final String CREATED = "created";
    private static final String REMOVED = "removed";

    private Deployments() {
    }

    // ------------------------------------------------------------------ backing up

    /** The backup of one deployment, filled while it is applied. Nothing is committed here. */
    static final class Backup {
        final String project;
        final String id = "d" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        private final ResourceResolver resolver;
        private final Resource root;
        private int components;
        private int fields;
        private final Set<String> pages = new LinkedHashSet<>();

        Backup(ResourceResolver resolver, String project) throws PersistenceException {
            this.resolver = resolver;
            this.project = project;
            Resource all = ResourceUtil.getOrCreateResource(resolver, ProjectStore.ROOT + "/" + project + "/backups",
                    Values.unstructured(), "nt:unstructured", false);
            this.root = resolver.create(all, id, Values.unstructured());
        }

        Resource component(String title, String type, String target, String entry) throws PersistenceException {
            Map<String, Object> props = Values.unstructured();
            props.put("componentTitle", title);
            props.put("componentType", type);
            props.put("targetPath", target);
            props.put("entry", entry);
            props.put("state", "fields");
            pages.add(Targets.pageOf(target));
            return resolver.create(root, "c" + components++, props);
        }

        /** Keep a value as it is, before it is changed. */
        Resource value(Resource record, String field, String label, Resource component, String name) throws PersistenceException {
            int n = 0;
            while (record.getChild("v" + n) != null) {
                n++;
            }
            Map<String, Object> props = Values.unstructured();
            props.put("field", field);
            props.put("label", label);
            props.put("name", name);
            String made = missing(component, name);
            if (made != null) {
                props.put("made", made);
            }
            Resource v = resolver.create(record, "v" + n, props);
            Values.copy(component, name, v, OLD);
            return v;
        }

        /** Note what a value is after the change, to see later whether somebody changed it again. */
        void changed(Resource value, Resource component) throws PersistenceException {
            String name = value.getValueMap().get("name", "");
            ProjectStore.writable(value).put("after", ProjectStore.json(Values.read(component, name)));
        }

        void created(Resource record, Resource component) throws PersistenceException {
            ProjectStore.writable(record).put("state", CREATED);
            ProjectStore.writable(record).put("after", ProjectStore.json(Values.tree(component)));
        }

        void hints(Resource record, List<String> names, boolean added) throws PersistenceException {
            ProjectStore.writable(record).put("hints", names.toArray(new String[0]));
            ProjectStore.writable(record).put("hintsAdded", added);
        }

        void count(int changed) {
            fields += changed;
        }

        /** Add the deployment to the project's list. */
        void finish(Calendar now, Map<String, Object> of) throws PersistenceException {
            Map<String, Object> note = new LinkedHashMap<>();
            note.put("id", id);
            note.put("at", now);
            note.put("by", resolver.getUserID());
            note.put("components", components);
            note.put("fields", fields);
            note.put("pages", new ArrayList<>(pages));
            if (of != null) {
                note.put("rollbackOf", of.get("id"));
                note.put("rollbackOfAt", of.get("at"));
            }
            ProjectStore.recordDeployment(resolver, project, note);
        }
    }

    /** The first node on the way to a property that is not there yet, and is made with it; or null. */
    private static String missing(Resource component, String name) {
        for (int slash = name.indexOf('/'); slash > 0; slash = name.indexOf('/', slash + 1)) {
            if (component.getChild(name.substring(0, slash)) == null) {
                return name.substring(0, slash);
            }
        }
        return null;
    }

    // ------------------------------------------------------------------ reading a backup

    private static Resource backup(ResourceResolver resolver, String project, String id) {
        Resource p = ProjectStore.existing(resolver, project);
        Resource r = id == null || !ID.matcher(id).matches() ? null : p.getChild("backups/" + id);
        if (r == null) {
            throw new IllegalArgumentException("There is no backup of this deployment");
        }
        return r;
    }

    /**
     * Every component of a deployment, compared with its backup. As Targets.preview, with component (the name to choose it
     * by) and in each field also replaced (what the deployment changed: name, before, after) and since (true when it was
     * changed again after the deployment).
     *
     * status: ready, gone (the component is not there any more), exists (one that was removed is there again), noPage,
     * noContainer, denied.
     */
    public static List<Map<String, Object>> compare(ResourceResolver resolver, String project, String id) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Resource record : backup(resolver, project, id).getChildren()) {
            out.add(compare(resolver, record));
        }
        return out;
    }

    private static Map<String, Object> compare(ResourceResolver resolver, Resource record) {
        ValueMap p = record.getValueMap();
        String target = Targets.checkPath(p.get("targetPath", ""));
        String type = p.get("componentType", "");
        String state = p.get("state", "");
        String path = Targets.pageOf(target);
        Resource component = resolver.getResource(target);
        Page page = Targets.page(resolver, path);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("component", record.getName());
        out.put("title", p.get("componentTitle", ""));
        out.put("type", type);
        out.put("target", target);
        out.put("page", path);
        out.put("pageTitle", page == null ? "" : Targets.title(page));
        out.put("status", status(resolver, target, component, state));
        out.put("targetType", component == null ? type : component.getResourceType());
        out.put("match", component == null ? "exact" : Targets.match(resolver, type, component.getResourceType()));
        out.put("knownType", true);
        List<Object> fields = new ArrayList<>();
        if (CREATED.equals(state)) {
            Map<String, Object> after = json(p.get("after", "null"));
            Map<String, Object> now = component == null ? null : Values.tree(component);
            fields.add(field(COMPONENT, "The whole component", Values.changes(now, null), Values.changes(null, after),
                    component == null ? "same" : "removed", component != null && !Values.same(now, after)));
        } else if (REMOVED.equals(state)) {
            Resource copy = record.getChild("component");
            Map<String, Object> old = copy == null ? null : Values.tree(copy);
            fields.add(field(COMPONENT, "The whole component", Values.changes(null, old), Values.changes(old, null),
                    component == null ? "added" : "same", false));
        } else {
            values(record).forEach((name, values) -> fields.add(compare(component, name, values)));
        }
        out.put("fields", fields);
        return out;
    }

    private static Map<String, Object> compare(Resource component, String field, List<Resource> values) {
        List<Map<String, Object>> changes = new ArrayList<>();
        List<Map<String, Object>> replaced = new ArrayList<>();
        boolean has = false;
        boolean had = false;
        boolean since = false;
        for (Resource v : values) {
            String name = v.getValueMap().get("name", "");
            Map<String, Object> old = Values.read(v, OLD);
            Map<String, Object> after = json(v.getValueMap().get("after", "null"));
            Map<String, Object> now = Values.read(component, name);
            has |= now != null;
            had |= old != null;
            since |= !Values.same(now, after) && !Values.same(now, old);
            changes.addAll(named(name, Values.changes(now, old)));
            replaced.addAll(named(name, Values.changes(old, after)));
        }
        return field(field, values.get(0).getValueMap().get("label", field), changes, replaced,
                changes.isEmpty() ? "same" : !has ? "added" : !had ? "removed" : "changed", since);
    }

    private static List<Map<String, Object>> named(String name, List<Map<String, Object>> changes) {
        changes.forEach(c -> c.put("name", "".equals(c.get("name")) ? name : name + "/" + c.get("name")));
        return changes;
    }

    private static Map<String, Object> field(String name, String label, List<Map<String, Object>> changes,
            List<Map<String, Object>> replaced, String kind, boolean since) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", name);
        out.put("label", label);
        out.put("kind", kind);
        out.put("changes", changes);
        out.put("replaced", replaced);
        out.put("since", since);
        return out;
    }

    private static Map<String, List<Resource>> values(Resource record) {
        Map<String, List<Resource>> out = new LinkedHashMap<>();
        for (Resource v : record.getChildren()) {
            out.computeIfAbsent(v.getValueMap().get("field", ""), k -> new ArrayList<>()).add(v);
        }
        return out;
    }

    private static Map<String, Object> json(String text) {
        return Values.normalize(JsonReader.parse(text));
    }

    private static String status(ResourceResolver resolver, String target, Resource component, String state) {
        if (resolver.getResource(Targets.pageOf(target) + "/jcr:content") == null) {
            return "noPage";
        }
        if (REMOVED.equals(state)) {
            return component != null ? "exists" : resolver.getResource(ResourceUtil.getParent(target)) == null ? "noContainer"
                    : Targets.may(resolver, target, Session.ACTION_ADD_NODE) ? "ready" : "denied";
        }
        return component == null ? "gone"
                : Targets.may(resolver, target, CREATED.equals(state) ? Session.ACTION_REMOVE : Session.ACTION_SET_PROPERTY) ? "ready" : "denied";
    }

    // ------------------------------------------------------------------ rolling back

    /**
     * Put back what a deployment replaced, and commit: all that was chosen, or nothing.
     *
     * @param chosen the names of the fields to put back, by the name of their component in the backup
     * @return for each chosen component its comparison before the change, with applied
     */
    public static List<Map<String, Object>> rollback(ResourceResolver resolver, String project, String id,
            Map<String, List<String>> chosen) throws PersistenceException {
        Resource source = backup(resolver, project, id);
        Map<String, Object> note = ProjectStore.deployment(resolver, project, id);
        Backup backup = new Backup(resolver, project);
        Calendar now = Calendar.getInstance();
        List<Map<String, Object>> results = new ArrayList<>();
        List<Resource> records = new ArrayList<>();
        source.getChildren().forEach(records::add);
        // last changed, first put back
        Collections.reverse(records);
        for (Resource record : records) {
            List<String> names = chosen.get(record.getName());
            if (names != null) {
                Map<String, Object> result = compare(resolver, record);
                boolean ready = "ready".equals(result.get("status"));
                result.put("applied", ready && restore(resolver, backup, record, names, now));
                results.add(result);
            }
        }
        if (backup.fields == 0) {
            throw new IllegalArgumentException("Nothing was rolled back: these values are there already, or cannot be changed");
        }
        backup.pages.forEach(page -> touchPage(resolver, page, now));
        backup.finish(now, note);
        boolean partly = false;
        for (Map<String, Object> component : compare(resolver, project, id)) {
            for (Object f : (List<?>) component.get("fields")) {
                partly |= !"same".equals(Values.map(f).get("kind"));
            }
        }
        Map<String, Object> done = new LinkedHashMap<>();
        done.put("at", now);
        done.put("by", resolver.getUserID());
        done.put("partly", partly);
        ProjectStore.changeDeployment(resolver, project, id, "rolledBack", done);
        if (note.get("rollbackOf") != null) {
            // the deployment that was rolled back is in place again
            ProjectStore.changeDeployment(resolver, project, String.valueOf(note.get("rollbackOf")), "rolledBack", null);
        }
        resolver.commit();
        return results;
    }

    private static boolean restore(ResourceResolver resolver, Backup backup, Resource record, List<String> names, Calendar now) throws PersistenceException {
        ValueMap p = record.getValueMap();
        String state = p.get("state", "");
        String target = p.get("targetPath", "");
        String entry = p.get("entry", "");
        Resource component = resolver.getResource(target);
        List<String> done = new ArrayList<>();
        Resource mine;
        if (CREATED.equals(state) || REMOVED.equals(state)) {
            if (!names.contains(COMPONENT)) {
                return false;
            }
            mine = backup.component(p.get("componentTitle", ""), p.get("componentType", ""), target, entry);
            if (CREATED.equals(state)) {
                Values.copyNode(component, mine, "component");
                ProjectStore.writable(mine).put("state", REMOVED);
                String next = next(component);
                if (next != null) {
                    ProjectStore.writable(mine).put("next", next);
                }
                resolver.delete(component);
            } else {
                Resource parent = resolver.getResource(ResourceUtil.getParent(target));
                component = Values.copyNode(record.getChild("component"), parent, ResourceUtil.getName(target));
                order(parent, component.getName(), p.get("next", String.class));
                backup.created(mine, component);
            }
            done.addAll(Arrays.asList(p.get("hints", new String[0])));
            backup.count(1);
        } else {
            mine = null;
            for (Map.Entry<String, List<Resource>> field : values(record).entrySet()) {
                boolean changed = false;
                for (Resource v : names.contains(field.getKey()) ? field.getValue() : Collections.<Resource>emptyList()) {
                    String name = Values.checkName(v.getValueMap().get("name", ""));
                    if (!Values.same(Values.read(component, name), Values.read(v, OLD))) {
                        if (mine == null) {
                            mine = backup.component(p.get("componentTitle", ""), p.get("componentType", ""), target, entry);
                        }
                        Resource kept = backup.value(mine, field.getKey(), v.getValueMap().get("label", ""), component, name);
                        Values.copy(v, OLD, component, name);
                        clean(resolver, component, name, v.getValueMap().get("made", String.class));
                        backup.changed(kept, component);
                        changed = true;
                    }
                }
                if (changed) {
                    done.add(field.getKey());
                }
            }
            if (mine == null) {
                return false;
            }
            backup.count(done.size());
            Targets.touch(component, "jcr:lastModified", resolver, now);
        }
        // the hints at the component say what the project was applied to
        boolean added = p.get("hintsAdded", true);
        List<String> hints = new ArrayList<>(Arrays.asList(p.get("hints", new String[0])));
        hints.retainAll(done);
        backup.hints(mine, ProjectStore.note(resolver, backup.project, entry, target, hints, !added), !added);
        return true;
    }

    /** Delete the nodes that were only made to hold a property, when there is nothing in them now. */
    private static void clean(ResourceResolver resolver, Resource component, String name, String made) throws PersistenceException {
        if (made == null || !name.startsWith(made + "/")) {
            return;
        }
        for (String path = ResourceUtil.getParent("/" + name).substring(1); path.length() >= made.length(); path = ResourceUtil.getParent("/" + path).substring(1)) {
            Resource r = component.getChild(path);
            if (r != null) {
                if (r.hasChildren() || !Collections.singleton("jcr:primaryType").containsAll(r.getValueMap().keySet())) {
                    return;
                }
                resolver.delete(r);
            }
        }
    }

    private static String next(Resource component) {
        boolean found = false;
        for (Resource r : component.getParent().getChildren()) {
            if (found) {
                return r.getName();
            }
            found = r.getName().equals(component.getName());
        }
        return null;
    }

    private static void order(Resource parent, String name, String next) throws PersistenceException {
        Node node = parent.adaptTo(Node.class);
        try {
            if (node != null && next != null && node.hasNode(next)) {
                node.orderBefore(name, next);
            }
        } catch (RepositoryException ex) {
            throw new PersistenceException("Cannot put " + name + " in its place: " + ex.getMessage(), ex);
        }
    }

    private static void touchPage(ResourceResolver resolver, String page, Calendar now) {
        try {
            Targets.touch(resolver.getResource(page + "/jcr:content"), "cq:lastModified", resolver, now);
        } catch (PersistenceException ex) {
            throw new IllegalStateException(ex.getMessage(), ex);
        }
    }
}
