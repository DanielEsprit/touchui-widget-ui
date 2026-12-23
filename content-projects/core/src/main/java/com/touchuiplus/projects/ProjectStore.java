package com.touchuiplus.projects;

import java.io.IOException;
import java.io.StringWriter;
import java.io.UncheckedIOException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;
import org.apache.sling.api.resource.ValueMap;

import com.touchuiplus.shared.JsonReader;
import com.touchuiplus.shared.JsonWriter;

/**
 * Content projects, stored with the caller's resource resolver:
 *
 * <pre>
 * /content/touch-ui-plus                  sling:Folder, hidden (not listed in Sites)
 *     content-projects                    sling:Folder
 *         spring-launch                   a project: jcr:title, jcr:description, created(By), jcr:lastModified(By),
 *             entries                       deployments (a JSON text for each time it was applied)
 *                 e1f0...                 a component: componentType, componentTitle, sourcePath, pagePath, pageTitle,
 *                                           origin, fields (JSON), applied (a JSON text for each component it was applied to)
 *             backups                       what each deployment replaced (see Deployments)
 * </pre>
 *
 * Under /content because that is where authors may write; /conf is for administrators.
 *
 * An entry has one or more fields. A field is a field of the component's dialog: name, label, and the values of the
 * properties it saves, by their path in the component (see {@link Values}).
 */
public final class ProjectStore {

    public static final String FOLDER = "/content/touch-ui-plus";
    public static final String ROOT = FOLDER + "/content-projects";

    private static final Pattern ID = Pattern.compile("[a-z0-9][a-z0-9_-]{0,63}");
    private static final Pattern ENTRY_ID = Pattern.compile("e[0-9a-f]{12}");
    private static final int MAX_DEPLOYMENTS = 100;

    private ProjectStore() {
    }

    /** A copied component: one per component and project. */
    public static final class Entry {
        public String project;
        public String projectTitle;
        public String id;
        public String type;
        public String title;
        public String path;
        public String page;
        public String pageTitle;
        /** Where it was copied (scheme and host), to tell sites apart. */
        public String origin;
        public Calendar modified;
        public String modifiedBy;
        public List<Field> fields = new ArrayList<>();
        /** path, at, by, names of every component the entry was applied to. */
        public List<Map<String, Object>> applied = new ArrayList<>();

        public Map<String, Object> toMap() {
            Map<String, Object> out = new LinkedHashMap<>();
            if (project != null) {
                out.put("project", project);
                out.put("projectTitle", projectTitle);
            }
            if (id != null) {
                out.put("id", id);
            }
            out.put("type", type);
            out.put("title", title);
            out.put("path", path);
            out.put("page", page);
            out.put("pageTitle", pageTitle);
            out.put("origin", origin);
            out.put("modified", modified);
            out.put("modifiedBy", modifiedBy);
            List<Object> list = new ArrayList<>();
            fields.forEach(f -> list.add(f.toMap()));
            out.put("fields", list);
            out.put("applied", applied);
            return out;
        }
    }

    /** One field of a dialog and everything it saves. */
    public static final class Field {
        public final String name;
        public final String label;
        public final Map<String, Map<String, Object>> values;

        Field(String name, String label, Map<String, Map<String, Object>> values) {
            this.name = name;
            this.label = label;
            this.values = values;
        }

        public Map<String, Object> toMap() {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("name", name);
            out.put("label", label);
            out.put("values", values);
            return out;
        }
    }

    // ------------------------------------------------------------------ JSON of an entry

    /**
     * An entry as the browser sends it, or as an exported project holds it.
     *
     * @throws IllegalArgumentException when it is not one
     */
    public static Entry parseEntry(Map<String, Object> json) {
        Entry e = new Entry();
        e.type = text(json, "type");
        if (!e.type.matches("[\\w./:-]{1,300}") || e.type.contains("..")) {
            throw new IllegalArgumentException("Not a component type: \"" + e.type + "\"");
        }
        e.title = text(json, "title");
        if (e.title.isEmpty()) {
            e.title = e.type.substring(e.type.lastIndexOf('/') + 1);
        }
        e.path = Targets.checkPath(text(json, "path"));
        e.page = Targets.pageOf(e.path);
        e.pageTitle = text(json, "pageTitle");
        e.origin = text(json, "origin");
        e.fields = parseFields(json.get("fields"));
        if (e.fields.isEmpty()) {
            throw new IllegalArgumentException("No fields were chosen");
        }
        return e;
    }

    private static List<Field> parseFields(Object raw) {
        List<Field> out = new ArrayList<>();
        if (raw instanceof List) {
            for (Object f : (List<?>) raw) {
                Map<String, Object> json = Values.map(f);
                Map<String, Map<String, Object>> values = new LinkedHashMap<>();
                for (Map.Entry<String, Object> v : Values.map(json.get("values")).entrySet()) {
                    values.put(Values.checkName(v.getKey()), Values.normalize(v.getValue()));
                }
                if (values.isEmpty()) {
                    throw new IllegalArgumentException("A field without values: " + json.get("name"));
                }
                String name = Values.checkName(json.get("name"));
                out.add(new Field(name, text(json, "label").isEmpty() ? name : text(json, "label"), values));
            }
        }
        return out;
    }

    private static String text(Map<String, Object> json, String name) {
        Object v = json.get(name);
        return v == null ? "" : v.toString().trim();
    }

    static String json(Object value) {
        StringWriter out = new StringWriter();
        try {
            new JsonWriter(out).value(value);
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
        return out.toString();
    }

    // ------------------------------------------------------------------ reading

    /** Every project, last changed first; without its fields' values. */
    public static List<Map<String, Object>> projects(ResourceResolver resolver) {
        List<Resource> found = projectResources(resolver);
        found.sort(Comparator.comparing((Resource r) -> r.getValueMap().get("jcr:lastModified", Calendar.getInstance())).reversed());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Resource r : found) {
            out.add(info(r));
        }
        return out;
    }

    private static List<Resource> projectResources(ResourceResolver resolver) {
        List<Resource> out = new ArrayList<>();
        Resource root = resolver.getResource(ROOT);
        if (root != null) {
            for (Resource r : root.getChildren()) {
                if (ID.matcher(r.getName()).matches()) {
                    out.add(r);
                }
            }
        }
        return out;
    }

    private static Map<String, Object> info(Resource r) {
        ValueMap p = r.getValueMap();
        Set<String> pages = new LinkedHashSet<>();
        int components = 0;
        Resource entries = r.getChild("entries");
        if (entries != null) {
            for (Resource e : entries.getChildren()) {
                components++;
                pages.add(e.getValueMap().get("pagePath", ""));
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", r.getName());
        out.put("title", p.get("jcr:title", r.getName()));
        out.put("description", p.get("jcr:description", ""));
        out.put("created", p.get("created", Calendar.class));
        out.put("createdBy", p.get("createdBy", ""));
        out.put("modified", p.get("jcr:lastModified", Calendar.class));
        out.put("modifiedBy", p.get("jcr:lastModifiedBy", ""));
        out.put("components", components);
        out.put("pages", pages.size());
        return out;
    }

    /** A project with everything in it, or null. */
    public static Map<String, Object> project(ResourceResolver resolver, String id) {
        Resource r = resource(resolver, id);
        if (r == null) {
            return null;
        }
        Map<String, Object> out = info(r);
        List<Object> entries = new ArrayList<>();
        entries(r).forEach(e -> entries.add(e.toMap()));
        out.put("entries", entries);
        out.put("deployments", jsonList(r.getValueMap().get("deployments", new String[0])));
        return out;
    }

    /** The entries of one project, or of all (project null), as they were added. */
    public static List<Entry> entries(ResourceResolver resolver, String project) {
        List<Entry> out = new ArrayList<>();
        if (project != null) {
            out.addAll(entries(existing(resolver, project)));
        } else {
            projectResources(resolver).forEach(r -> out.addAll(entries(r)));
        }
        return out;
    }

    private static List<Entry> entries(Resource project) {
        List<Entry> out = new ArrayList<>();
        Resource entries = project.getChild("entries");
        if (entries != null) {
            for (Resource r : entries.getChildren()) {
                if (ENTRY_ID.matcher(r.getName()).matches()) {
                    out.add(entry(project, r));
                }
            }
        }
        return out;
    }

    public static Entry entry(ResourceResolver resolver, String project, String id) {
        Resource p = existing(resolver, project);
        return entry(p, existingEntry(p, id));
    }

    private static Entry entry(Resource project, Resource r) {
        ValueMap p = r.getValueMap();
        Entry e = new Entry();
        e.project = project.getName();
        e.projectTitle = project.getValueMap().get("jcr:title", project.getName());
        e.id = r.getName();
        e.type = p.get("componentType", "");
        e.title = p.get("componentTitle", "");
        e.path = p.get("sourcePath", "");
        e.page = p.get("pagePath", "");
        e.pageTitle = p.get("pageTitle", "");
        e.origin = p.get("origin", "");
        e.modified = p.get("jcr:lastModified", Calendar.class);
        e.modifiedBy = p.get("jcr:lastModifiedBy", "");
        e.fields = parseFields(JsonReader.parse(p.get("fields", "[]")));
        e.applied = jsonList(p.get("applied", new String[0]));
        return e;
    }

    private static List<Map<String, Object>> jsonList(String[] texts) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String t : texts) {
            out.add(JsonReader.parseObject(t));
        }
        return out;
    }

    /** True when every word is in the entry: its component, page, properties or values. */
    public static boolean matches(Entry e, String query) {
        StringBuilder text = new StringBuilder();
        for (String t : Arrays.asList(e.projectTitle, e.type, e.title, e.path, e.pageTitle)) {
            text.append(t).append('\n');
        }
        for (Field f : e.fields) {
            text.append(f.label).append('\n').append(json(f.values)).append('\n');
        }
        String all = text.toString().toLowerCase();
        for (String word : query.toLowerCase().trim().split("\\s+")) {
            // values are searched as JSON text, which escapes some characters
            String escaped = json(word);
            if (!all.contains(word) && !all.contains(escaped.substring(1, escaped.length() - 1))) {
                return false;
            }
        }
        return true;
    }

    /**
     * Which components of a page are in projects: copied from there, or applied to.
     *
     * @return component path: a list of project, title, entry, role (source or applied), fields (name: same or changed)
     */
    public static Map<String, Object> usage(ResourceResolver resolver, String page) {
        Map<String, Object> out = new LinkedHashMap<>();
        String prefix = page + "/jcr:content";
        for (Entry e : entries(resolver, null)) {
            if (within(e.path, prefix)) {
                use(resolver, out, e, e.path, "source", null);
            }
            for (Map<String, Object> a : e.applied) {
                String path = String.valueOf(a.get("path"));
                if (within(path, prefix) && !path.equals(e.path)) {
                    use(resolver, out, e, path, "applied", (List<?>) a.get("names"));
                }
            }
        }
        return out;
    }

    private static boolean within(String path, String prefix) {
        return path.equals(prefix) || path.startsWith(prefix + "/");
    }

    @SuppressWarnings("unchecked")
    private static void use(ResourceResolver resolver, Map<String, Object> out, Entry e, String path, String role, List<?> names) {
        Map<String, Object> use = new LinkedHashMap<>();
        use.put("project", e.project);
        use.put("title", e.projectTitle);
        use.put("entry", e.id);
        use.put("role", role);
        use.put("fields", states(resolver.getResource(path), e, names));
        ((List<Object>) out.computeIfAbsent(path, k -> new ArrayList<>())).add(use);
    }

    /** Whether each field has the project's value in a component now: field name: same or changed. */
    public static Map<String, Object> states(Resource component, Entry e, List<?> names) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Field f : e.fields) {
            if (names == null || names.contains(f.name)) {
                boolean same = component != null;
                for (Map.Entry<String, Map<String, Object>> v : f.values.entrySet()) {
                    Map<String, Object> now = Values.read(component, v.getKey());
                    same = same && Values.same(now, Values.fit(v.getValue(), now));
                }
                out.put(f.name, same ? "same" : "changed");
            }
        }
        return out;
    }

    // ------------------------------------------------------------------ writing

    /** Create a project; its id is made from the title. Not committed. */
    public static String create(ResourceResolver resolver, String title, String description) throws PersistenceException {
        if (title == null || title.trim().isEmpty()) {
            throw new IllegalArgumentException("A project needs a title");
        }
        Resource root = root(resolver);
        String base = idOf(title);
        String id = base;
        for (int n = 2; root.getChild(id) != null; n++) {
            id = base + "-" + n;
        }
        write(resolver, root, id, title, description);
        return id;
    }

    private static String idOf(String title) {
        String id = Normalizer.normalize(title, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase()
                .replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        id = id.length() > 50 ? id.substring(0, 50).replaceAll("-+$", "") : id;
        return id.isEmpty() ? "project" : id;
    }

    private static Resource root(ResourceResolver resolver) throws PersistenceException {
        Map<String, Object> hidden = new LinkedHashMap<>();
        hidden.put("jcr:primaryType", "sling:Folder");
        hidden.put("jcr:title", "Touch UI + Plus");
        hidden.put("hidden", true);
        ResourceUtil.getOrCreateResource(resolver, FOLDER, hidden, "sling:Folder", false);
        return ResourceUtil.getOrCreateResource(resolver, ROOT,
                Collections.singletonMap("jcr:primaryType", (Object) "sling:Folder"), "sling:Folder", false);
    }

    private static Resource write(ResourceResolver resolver, Resource root, String id, String title, String description) throws PersistenceException {
        Map<String, Object> props = new LinkedHashMap<>();
        props.put("jcr:primaryType", "nt:unstructured");
        props.put("jcr:title", title.trim());
        if (description != null && !description.trim().isEmpty()) {
            props.put("jcr:description", description.trim());
        }
        props.put("created", Calendar.getInstance());
        props.put("createdBy", resolver.getUserID());
        Resource project = resolver.create(root, id, props);
        resolver.create(project, "entries", Collections.singletonMap("jcr:primaryType", (Object) "nt:unstructured"));
        touch(project);
        return project;
    }

    /** Change a project's title and description. Not committed. */
    public static void update(ResourceResolver resolver, String id, String title, String description) throws PersistenceException {
        if (title == null || title.trim().isEmpty()) {
            throw new IllegalArgumentException("A project needs a title");
        }
        Resource project = existing(resolver, id);
        ModifiableValueMap p = writable(project);
        p.put("jcr:title", title.trim());
        p.put("jcr:description", description == null ? "" : description.trim());
        touch(project);
    }

    public static void delete(ResourceResolver resolver, String id) throws PersistenceException {
        resolver.delete(existing(resolver, id));
    }

    /**
     * Add a component's fields to a project. When the component is in it already, its chosen fields are added or replaced
     * and the others stay. Not committed.
     *
     * @return the entry's id
     */
    public static String add(ResourceResolver resolver, String project, Entry entry) throws PersistenceException {
        Resource p = existing(resolver, project);
        Entry stored = null;
        for (Entry e : entries(p)) {
            if (e.path.equals(entry.path) && e.origin.equals(entry.origin) && e.type.equals(entry.type)) {
                stored = e;
            }
        }
        if (stored != null) {
            Map<String, Field> fields = new LinkedHashMap<>();
            stored.fields.forEach(f -> fields.put(f.name, f));
            entry.fields.forEach(f -> fields.put(f.name, f));
            entry.fields = new ArrayList<>(fields.values());
            entry.applied = stored.applied;
        }
        String id = stored != null ? stored.id : "e" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        save(resolver, p, id, entry);
        return id;
    }

    private static void save(ResourceResolver resolver, Resource project, String id, Entry e) throws PersistenceException {
        Resource entries = project.getChild("entries");
        if (entries == null) {
            entries = resolver.create(project, "entries", Collections.singletonMap("jcr:primaryType", (Object) "nt:unstructured"));
        }
        Resource r = entries.getChild(id);
        if (r == null) {
            r = resolver.create(entries, id, Collections.singletonMap("jcr:primaryType", (Object) "nt:unstructured"));
        }
        List<Object> fields = new ArrayList<>();
        e.fields.forEach(f -> fields.add(f.toMap()));
        ModifiableValueMap p = writable(r);
        p.put("componentType", e.type);
        p.put("componentTitle", e.title);
        p.put("sourcePath", e.path);
        p.put("pagePath", e.page);
        p.put("pageTitle", e.pageTitle);
        p.put("origin", e.origin);
        p.put("fields", json(fields));
        p.put("applied", e.applied.stream().map(ProjectStore::json).toArray(String[]::new));
        touch(r);
        touch(project);
    }

    /** Take a component, or one of its fields (field not null), out of a project. Not committed. */
    public static void remove(ResourceResolver resolver, String project, String id, String field) throws PersistenceException {
        Resource p = existing(resolver, project);
        Resource r = existingEntry(p, id);
        Entry e = entry(p, r);
        if (field != null) {
            e.fields.removeIf(f -> f.name.equals(field));
        }
        if (field == null || e.fields.isEmpty()) {
            resolver.delete(r);
            touch(p);
        } else {
            save(resolver, p, id, e);
        }
    }

    /** Read an entry's fields again from the component they were copied from. Not committed. */
    public static void refresh(ResourceResolver resolver, String project, String id) throws PersistenceException {
        Resource p = existing(resolver, project);
        Entry e = entry(p, existingEntry(p, id));
        Resource component = resolver.getResource(e.path);
        if (component == null) {
            throw new IllegalArgumentException("The component is not on this server any more: " + e.path);
        }
        List<Field> fields = new ArrayList<>();
        for (Field f : e.fields) {
            Map<String, Map<String, Object>> values = new LinkedHashMap<>();
            f.values.keySet().forEach(name -> values.put(name, Values.read(component, name)));
            fields.add(new Field(f.name, f.label, values));
        }
        e.fields = fields;
        save(resolver, p, id, e);
    }

    /**
     * Note that fields of an entry were applied to a component, or (add false) that they are not any more. Not committed.
     *
     * @return the names this added or took away
     */
    static List<String> note(ResourceResolver resolver, String project, String id, String target, List<String> names, boolean add) throws PersistenceException {
        Resource r = existing(resolver, project).getChild("entries/" + id);
        if (r == null) {
            // taken out of the project since
            return new ArrayList<>();
        }
        List<Map<String, Object>> applied = jsonList(r.getValueMap().get("applied", new String[0]));
        Set<String> all = new LinkedHashSet<>();
        for (Map<String, Object> a : applied) {
            if (target.equals(a.get("path"))) {
                ((List<?>) a.get("names")).forEach(n -> all.add(String.valueOf(n)));
            }
        }
        List<String> changed = new ArrayList<>(names);
        changed.removeIf(n -> all.contains(n) == add);
        if (add) {
            all.addAll(names);
        } else {
            all.removeAll(names);
        }
        applied.removeIf(a -> target.equals(a.get("path")));
        if (!all.isEmpty()) {
            Map<String, Object> note = new LinkedHashMap<>();
            note.put("path", target);
            note.put("at", Calendar.getInstance());
            note.put("by", resolver.getUserID());
            note.put("names", new ArrayList<>(all));
            applied.add(note);
        }
        writable(r).put("applied", applied.stream().map(ProjectStore::json).toArray(String[]::new));
        return changed;
    }

    /** Add a deployment to a project's list; the oldest ones are dropped, with their backups. Not committed. */
    static void recordDeployment(ResourceResolver resolver, String project, Map<String, Object> note) throws PersistenceException {
        Resource r = existing(resolver, project);
        List<Map<String, Object>> all = jsonList(r.getValueMap().get("deployments", new String[0]));
        all.add(0, note);
        while (all.size() > MAX_DEPLOYMENTS) {
            Object id = all.remove(all.size() - 1).get("id");
            Resource backup = id == null ? null : r.getChild("backups/" + id);
            if (backup != null) {
                resolver.delete(backup);
            }
        }
        saveDeployments(r, all);
    }

    private static void saveDeployments(Resource project, List<Map<String, Object>> all) throws PersistenceException {
        writable(project).put("deployments", all.stream().map(ProjectStore::json).toArray(String[]::new));
    }

    static Map<String, Object> deployment(ResourceResolver resolver, String project, String id) {
        for (Map<String, Object> d : jsonList(existing(resolver, project).getValueMap().get("deployments", new String[0]))) {
            if (id.equals(d.get("id"))) {
                return d;
            }
        }
        throw new IllegalArgumentException("There is no such deployment");
    }

    /** Set a value of a deployment's note, or remove it (null). Not committed. */
    static void changeDeployment(ResourceResolver resolver, String project, String id, String name, Object value) throws PersistenceException {
        Resource r = existing(resolver, project);
        List<Map<String, Object>> all = jsonList(r.getValueMap().get("deployments", new String[0]));
        for (Map<String, Object> d : all) {
            if (id.equals(d.get("id"))) {
                if (value == null) {
                    d.remove(name);
                } else {
                    d.put(name, value);
                }
            }
        }
        saveDeployments(r, all);
    }

    /**
     * Create a project from an exported one.
     *
     * @param mode what to do when there is a project with its id: "copy" (keep both), "replace", or null to refuse
     * @return the id
     */
    public static String importProject(ResourceResolver resolver, String text, String mode) throws PersistenceException {
        Map<String, Object> json = JsonReader.parseObject(text);
        if (!"content-project".equals(json.get("touchUiPlus")) || !(json.get("entries") instanceof List)) {
            throw new IllegalArgumentException("This is not an exported content project");
        }
        String title = text(json, "title");
        String id = text(json, "id");
        if (title.isEmpty() || !ID.matcher(id).matches()) {
            throw new IllegalArgumentException("The project has no title or id");
        }
        List<Entry> entries = new ArrayList<>();
        for (Object e : (List<?>) json.get("entries")) {
            entries.add(parseEntry(Values.map(e)));
        }
        Resource root = root(resolver);
        Resource there = root.getChild(id);
        if (there != null && "replace".equals(mode)) {
            // what it was applied to here stays known
            Map<String, List<Map<String, Object>>> applied = new LinkedHashMap<>();
            entries(there).forEach(e -> applied.put(e.type + "\n" + e.path, e.applied));
            entries.forEach(e -> e.applied = applied.getOrDefault(e.type + "\n" + e.path, e.applied));
            // so do its deployments and their backups
            if (there.getChild("entries") != null) {
                resolver.delete(there.getChild("entries"));
            }
            update(resolver, id, title, text(json, "description"));
        } else if (there != null && !"copy".equals(mode)) {
            throw new IllegalArgumentException("There is a project \"" + id + "\" already");
        } else if (there != null) {
            id = create(resolver, title, text(json, "description"));
        } else {
            write(resolver, root, id, title, text(json, "description"));
        }
        for (Entry e : entries) {
            add(resolver, id, e);
        }
        return id;
    }

    /** A project as a file for another server. */
    public static String export(ResourceResolver resolver, String id) {
        Map<String, Object> project = project(resolver, id);
        if (project == null) {
            throw new IllegalArgumentException("No content project \"" + id + "\"");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("touchUiPlus", "content-project");
        out.put("version", 1);
        for (String name : Arrays.asList("id", "title", "description")) {
            out.put(name, project.get(name));
        }
        List<Object> entries = new ArrayList<>();
        for (Entry e : entries(resolver, id)) {
            Map<String, Object> entry = e.toMap();
            Arrays.asList("project", "projectTitle", "id", "applied").forEach(entry::remove);
            entries.add(entry);
        }
        out.put("entries", entries);
        return json(out);
    }

    // ------------------------------------------------------------------ helpers

    private static Resource resource(ResourceResolver resolver, String id) {
        return id == null || !ID.matcher(id).matches() ? null : resolver.getResource(ROOT + "/" + id);
    }

    static Resource existing(ResourceResolver resolver, String id) {
        Resource r = resource(resolver, id);
        if (r == null) {
            throw new IllegalArgumentException("No content project \"" + id + "\"");
        }
        return r;
    }

    private static Resource existingEntry(Resource project, String id) {
        Resource r = id == null || !ENTRY_ID.matcher(id).matches() ? null : project.getChild("entries/" + id);
        if (r == null) {
            throw new IllegalArgumentException("No such component in " + project.getName());
        }
        return r;
    }

    private static void touch(Resource r) throws PersistenceException {
        ModifiableValueMap p = writable(r);
        p.put("jcr:lastModified", Calendar.getInstance());
        p.put("jcr:lastModifiedBy", String.valueOf(r.getResourceResolver().getUserID()));
    }

    static ModifiableValueMap writable(Resource r) throws PersistenceException {
        ModifiableValueMap p = r.adaptTo(ModifiableValueMap.class);
        if (p == null) {
            throw new PersistenceException("not writable: " + r.getPath());
        }
        return p;
    }
}
