package com.touchuiplus.projects;

import java.io.InputStream;
import java.lang.reflect.Array;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;

/**
 * The values of component properties, as they are copied, stored in a project and applied. The same JSON everywhere:
 *
 * <pre>
 * null                                                   the property is not set
 * {"type": "String", "value": "Hello"}                   one value; every type is written as text
 * {"type": "Long", "value": ["1", "2"]}                  several values
 * {"type": "Node", "props": {name: value}, "nodes": {name: node}}    a child node (a multifield and its items)
 * </pre>
 */
public final class Values {

    static final String NODE = "Node";
    private static final Set<String> TYPES = new HashSet<>(Arrays.asList("String", "Long", "Double", "Decimal", "Boolean", "Date"));
    /** Managed by the repository, or what makes a component what it is: never copied. */
    private static final Set<String> PROTECTED = new HashSet<>(Arrays.asList("jcr:primaryType", "jcr:mixinTypes", "jcr:uuid",
            "jcr:created", "jcr:createdBy", "jcr:lastModified", "jcr:lastModifiedBy", "jcr:baseVersion", "jcr:versionHistory",
            "jcr:predecessors", "jcr:isCheckedOut", "jcr:lockOwner", "jcr:lockIsDeep", "sling:resourceType", "sling:resourceSuperType"));
    private static final int MAX_DEPTH = 12;

    private Values() {
    }

    // ------------------------------------------------------------------ checking what comes in

    /**
     * A property path relative to the component ("jcr:title", "image/fileReference").
     *
     * @throws IllegalArgumentException when it leaves the component or is a protected property
     */
    public static String checkName(Object raw) {
        String name = raw == null ? "" : raw.toString();
        if (name.startsWith("./")) {
            name = name.substring(2);
        }
        for (String part : name.split("/", -1)) {
            if (!isNodeName(part) || isProtected(part)) {
                throw new IllegalArgumentException("Not a property that can be copied: \"" + raw + "\"");
            }
        }
        return name;
    }

    private static boolean isNodeName(String part) {
        return !part.trim().isEmpty() && part.equals(part.trim()) && !".".equals(part) && !"..".equals(part)
                && part.matches("(?:[A-Za-z][A-Za-z0-9_.-]*:)?[^/:\\[\\]*|@]+");
    }

    private static boolean isProtected(String part) {
        return PROTECTED.contains(part) || part.startsWith("rep:") || part.startsWith("cq:Live");
    }

    /** A value from JSON, with only what the format has. */
    public static Map<String, Object> normalize(Object raw) {
        return normalize(raw, 0);
    }

    private static Map<String, Object> normalize(Object raw, int depth) {
        if (raw == null) {
            return null;
        }
        if (!(raw instanceof Map) || depth > MAX_DEPTH) {
            throw new IllegalArgumentException("Not a copied value");
        }
        Map<?, ?> in = (Map<?, ?>) raw;
        Map<String, Object> out = new LinkedHashMap<>();
        String type = String.valueOf(in.get("type"));
        out.put("type", type);
        if (NODE.equals(type)) {
            out.put("props", children(in.get("props"), depth, false));
            out.put("nodes", children(in.get("nodes"), depth, true));
            return out;
        }
        if (!TYPES.contains(type)) {
            throw new IllegalArgumentException("Unknown property type \"" + type + "\"");
        }
        Object value = in.get("value");
        if (value instanceof List) {
            List<String> texts = new ArrayList<>();
            for (Object v : (List<?>) value) {
                texts.add(checked(type, v));
            }
            out.put("value", texts);
        } else {
            out.put("value", checked(type, value));
        }
        return out;
    }

    private static Map<String, Object> children(Object raw, int depth, boolean nodes) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (raw instanceof Map) {
            for (Map.Entry<?, ?> e : ((Map<?, ?>) raw).entrySet()) {
                String name = String.valueOf(e.getKey());
                if (!isNodeName(name)) {
                    throw new IllegalArgumentException("Not a property that can be copied: \"" + name + "\"");
                }
                Map<String, Object> value = isProtected(name) ? null : normalize(e.getValue(), depth + 1);
                if (value != null) {
                    if (nodes != NODE.equals(value.get("type"))) {
                        throw new IllegalArgumentException("Not a copied value: \"" + name + "\"");
                    }
                    out.put(name, value);
                }
            }
        }
        return out;
    }

    private static String checked(String type, Object value) {
        String text = value == null ? "" : value.toString();
        toJava(type, text);
        return text;
    }

    // ------------------------------------------------------------------ reading content

    /** The value a component has now; null when the property is not set. */
    public static Map<String, Object> read(Resource component, String name) {
        if (component == null) {
            return null;
        }
        int slash = name.lastIndexOf('/');
        Resource parent = slash < 0 ? component : component.getChild(name.substring(0, slash));
        if (parent == null) {
            return null;
        }
        String last = name.substring(slash + 1);
        Object value = parent.getValueMap().get(last);
        if (value != null) {
            return of(value);
        }
        Resource child = parent.getChild(last);
        return child == null ? null : node(child, 0);
    }

    /** A whole component (or other node) as a value. */
    static Map<String, Object> tree(Resource r) {
        return node(r, 0);
    }

    private static Map<String, Object> node(Resource r, int depth) {
        Map<String, Object> props = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : r.getValueMap().entrySet()) {
            Map<String, Object> value = isProtected(e.getKey()) || !isNodeName(e.getKey()) ? null : of(e.getValue());
            if (value != null) {
                props.put(e.getKey(), value);
            }
        }
        Map<String, Object> nodes = new LinkedHashMap<>();
        if (depth < MAX_DEPTH) {
            for (Resource child : r.getChildren()) {
                if (isNodeName(child.getName()) && !isProtected(child.getName())) {
                    nodes.put(child.getName(), node(child, depth + 1));
                }
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", NODE);
        out.put("props", props);
        out.put("nodes", nodes);
        return out;
    }

    private static Map<String, Object> of(Object value) {
        Object first = value;
        Object text;
        if (value.getClass().isArray()) {
            List<String> texts = new ArrayList<>();
            for (int i = 0; i < Array.getLength(value); i++) {
                texts.add(text(Array.get(value, i)));
            }
            first = Array.getLength(value) == 0 ? "" : Array.get(value, 0);
            text = texts;
        } else {
            text = text(value);
        }
        if (first instanceof InputStream) {
            return null;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", first instanceof Boolean ? "Boolean" : first instanceof BigDecimal ? "Decimal"
                : first instanceof Double || first instanceof Float ? "Double" : first instanceof Number ? "Long"
                : first instanceof Calendar || first instanceof Date ? "Date" : "String");
        out.put("value", text);
        return out;
    }

    private static String text(Object value) {
        if (value instanceof Date) {
            Calendar c = Calendar.getInstance();
            c.setTime((Date) value);
            return text(c);
        }
        if (value instanceof Calendar) {
            Calendar c = (Calendar) value;
            return DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(c.toInstant().atZone(c.getTimeZone().toZoneId()));
        }
        return String.valueOf(value);
    }

    // ------------------------------------------------------------------ writing content

    private static Object toJava(String type, String text) {
        try {
            switch (type) {
                case "Long":
                    return Long.valueOf(text.trim());
                case "Double":
                    return Double.valueOf(text.trim());
                case "Decimal":
                    return new BigDecimal(text.trim());
                case "Boolean":
                    return Boolean.valueOf(text.trim());
                case "Date":
                    return calendar(text.trim());
                default:
                    return text;
            }
        } catch (RuntimeException ex) {
            throw new IllegalArgumentException("Not a " + type + ": \"" + text + "\"");
        }
    }

    private static Calendar calendar(String text) {
        if (text.length() == 10) {
            return GregorianCalendar.from(LocalDate.parse(text).atStartOfDay(ZoneId.systemDefault()));
        }
        // Sling's own format has no colon in the offset
        String iso = text.replaceFirst("([+-]\\d\\d)(\\d\\d)$", "$1:$2");
        ZonedDateTime date = iso.matches(".*(?:Z|[+-]\\d\\d:\\d\\d)$") ? OffsetDateTime.parse(iso).toZonedDateTime()
                : LocalDateTime.parse(iso).atZone(ZoneId.systemDefault());
        return GregorianCalendar.from(date);
    }

    private static Object java(Map<String, Object> value) {
        String type = (String) value.get("type");
        if (!(value.get("value") instanceof List)) {
            return toJava(type, (String) value.get("value"));
        }
        List<?> texts = (List<?>) value.get("value");
        Object array = Array.newInstance(javaType(type), texts.size());
        for (int i = 0; i < texts.size(); i++) {
            Array.set(array, i, toJava(type, (String) texts.get(i)));
        }
        return array;
    }

    private static Class<?> javaType(String type) {
        switch (type) {
            case "Long":
                return Long.class;
            case "Double":
                return Double.class;
            case "Decimal":
                return BigDecimal.class;
            case "Boolean":
                return Boolean.class;
            case "Date":
                return Calendar.class;
            default:
                return String.class;
        }
    }

    /** Set a property (or child node) of a component; null removes it. Not committed. */
    public static void write(Resource component, String name, Map<String, Object> value) throws PersistenceException {
        ResourceResolver resolver = component.getResourceResolver();
        String[] parts = name.split("/");
        Resource parent = component;
        for (int i = 0; i < parts.length - 1; i++) {
            Resource next = parent.getChild(parts[i]);
            if (next == null) {
                if (value == null) {
                    return;
                }
                next = resolver.create(parent, parts[i], unstructured());
            }
            parent = next;
        }
        String last = parts[parts.length - 1];
        ModifiableValueMap props = parent.adaptTo(ModifiableValueMap.class);
        if (props == null) {
            throw new PersistenceException("not writable: " + parent.getPath());
        }
        Resource child = parent.getChild(last);
        // a property can have the same path as a child: it is not one
        boolean isNode = child != null && !props.containsKey(last);
        if (value == null || NODE.equals(value.get("type"))) {
            props.remove(last);
            if (isNode) {
                resolver.delete(child);
            }
            if (value != null) {
                create(resolver, parent, last, value);
            }
        } else {
            props.put(last, java(value));
        }
    }

    static Map<String, Object> unstructured() {
        return new LinkedHashMap<>(Collections.singletonMap("jcr:primaryType", "nt:unstructured"));
    }

    private static void create(ResourceResolver resolver, Resource parent, String name, Map<String, Object> node) throws PersistenceException {
        Map<String, Object> props = unstructured();
        for (Map.Entry<String, Object> e : map(node.get("props")).entrySet()) {
            props.put(e.getKey(), java(map(e.getValue())));
        }
        Resource created = resolver.create(parent, name, props);
        for (Map.Entry<String, Object> e : map(node.get("nodes")).entrySet()) {
            create(resolver, created, e.getKey(), map(e.getValue()));
        }
    }

    // ------------------------------------------------------------------ copying content as it is

    /**
     * Make a property (or child node) the same as another one: with its type, and with everything in it, also what is not
     * read as a value (types of nodes, files). Removes it when the other one is not there. Not committed.
     */
    static void copy(Resource from, String fromName, Resource to, String toName) throws PersistenceException {
        int slash = fromName.lastIndexOf('/');
        Resource source = slash < 0 ? from : from.getChild(fromName.substring(0, slash));
        String last = fromName.substring(slash + 1);
        Object raw = source == null ? null : source.getValueMap().get(last);
        Resource node = source == null || raw != null ? null : source.getChild(last);
        write(to, toName, null);
        if (raw == null && node == null) {
            return;
        }
        Resource parent = to;
        String[] parts = toName.split("/");
        for (int i = 0; i < parts.length - 1; i++) {
            Resource next = parent.getChild(parts[i]);
            parent = next == null ? to.getResourceResolver().create(parent, parts[i], unstructured()) : next;
        }
        if (raw != null) {
            ProjectStore.writable(parent).put(parts[parts.length - 1], raw);
        } else {
            copyNode(node, parent, parts[parts.length - 1]);
        }
    }

    static Resource copyNode(Resource from, Resource parent, String name) throws PersistenceException {
        Map<String, Object> props = new LinkedHashMap<>(from.getValueMap());
        // the repository sets these itself
        props.keySet().removeAll(Arrays.asList("jcr:uuid", "jcr:baseVersion", "jcr:versionHistory", "jcr:predecessors",
                "jcr:isCheckedOut", "jcr:lockOwner", "jcr:lockIsDeep"));
        if (String.valueOf(props.get("jcr:primaryType")).matches("nt:(?:file|folder)")) {
            props.keySet().removeAll(Arrays.asList("jcr:created", "jcr:createdBy"));
        }
        if (props.get("jcr:mixinTypes") instanceof String[]) {
            props.put("jcr:mixinTypes", Arrays.stream((String[]) props.get("jcr:mixinTypes")).filter(m -> !m.startsWith("mix:")).toArray(String[]::new));
        }
        Resource made = parent.getResourceResolver().create(parent, name, props);
        for (Resource child : from.getChildren()) {
            if (!child.getName().startsWith("rep:")) {
                copyNode(child, made, child.getName());
            }
        }
        return made;
    }

    // ------------------------------------------------------------------ comparing

    /**
     * The value as it would be written over an existing one. A form sends text; when the property already holds, say, a
     * number or a list, the value keeps that type if it can.
     */
    public static Map<String, Object> fit(Map<String, Object> value, Map<String, Object> existing) {
        if (value == null || existing == null || NODE.equals(value.get("type")) || NODE.equals(existing.get("type"))) {
            return value;
        }
        Map<String, Object> out = new LinkedHashMap<>(value);
        if (existing.get("value") instanceof List && !(value.get("value") instanceof List)) {
            out.put("value", new ArrayList<>(Collections.singletonList(value.get("value"))));
        }
        if ("String".equals(value.get("type")) && !"String".equals(existing.get("type"))) {
            Map<String, Object> typed = new LinkedHashMap<>(out);
            typed.put("type", existing.get("type"));
            try {
                Object made = java(typed);
                // "yes" is not a Boolean, although it parses as one
                if (!"Boolean".equals(existing.get("type")) || same(of(made), out)) {
                    return typed;
                }
            } catch (IllegalArgumentException ex) {
                return out;
            }
        }
        return out;
    }

    public static boolean same(Map<String, Object> a, Map<String, Object> b) {
        return flat(a).equals(flat(b));
    }

    /** Every single value below a value, by its path ("item0/label"; "" for the value itself), in a comparable form. */
    private static Map<String, Object> flat(Map<String, Object> value) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Map<String, Object>> e : leaves(value).entrySet()) {
            Object v = e.getValue().get("value");
            boolean date = "Date".equals(e.getValue().get("type"));
            List<Object> texts = new ArrayList<>();
            for (Object t : v instanceof List ? (List<?>) v : Collections.singletonList(v)) {
                // line ends differ between what a form shows and what it saves
                texts.add(date ? (Object) calendar(String.valueOf(t)).toInstant() : String.valueOf(t).replace("\r\n", "\n"));
            }
            out.put(e.getKey(), texts);
        }
        return out;
    }

    private static Map<String, Map<String, Object>> leaves(Map<String, Object> value) {
        Map<String, Map<String, Object>> out = new LinkedHashMap<>();
        collect(value, "", out);
        return out;
    }

    private static void collect(Map<String, Object> value, String path, Map<String, Map<String, Object>> out) {
        if (value == null) {
            return;
        }
        if (!NODE.equals(value.get("type"))) {
            out.put(path, value);
            return;
        }
        String prefix = path.isEmpty() ? "" : path + "/";
        for (String part : new String[] { "props", "nodes" }) {
            for (Map.Entry<String, Object> e : map(value.get(part)).entrySet()) {
                collect(map(e.getValue()), prefix + e.getKey(), out);
            }
        }
    }

    /** The single values that differ: name (inside the property), before, after. */
    public static List<Map<String, Object>> changes(Map<String, Object> before, Map<String, Object> after) {
        Map<String, Map<String, Object>> a = leaves(before);
        Map<String, Map<String, Object>> b = leaves(after);
        Set<String> names = new java.util.LinkedHashSet<>(b.keySet());
        names.addAll(a.keySet());
        List<Map<String, Object>> out = new ArrayList<>();
        for (String name : names) {
            if (!same(a.get(name), b.get(name))) {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("name", name);
                row.put("before", a.get(name));
                row.put("after", b.get(name));
                out.add(row);
            }
        }
        return out;
    }

    /** The value with one path in its texts replaced by another: links that should stay within the new site. */
    public static Map<String, Object> rewrite(Map<String, Object> value, String from, String to) {
        if (value == null || from.equals(to)) {
            return value;
        }
        Map<String, Object> out = new LinkedHashMap<>(value);
        if (NODE.equals(value.get("type"))) {
            for (String part : new String[] { "props", "nodes" }) {
                Map<String, Object> children = new LinkedHashMap<>();
                map(value.get(part)).forEach((name, v) -> children.put(name, rewrite(map(v), from, to)));
                out.put(part, children);
            }
        } else if (value.get("value") instanceof List) {
            List<String> texts = new ArrayList<>();
            ((List<?>) value.get("value")).forEach(t -> texts.add(rewrite((String) t, from, to)));
            out.put("value", texts);
        } else {
            out.put("value", rewrite((String) value.get("value"), from, to));
        }
        return out;
    }

    private static String rewrite(String text, String from, String to) {
        // the whole path or a page below it, not another path that starts the same
        return text.replaceAll("(?<![\\w/.-])" + java.util.regex.Pattern.quote(from) + "(?![\\w-])",
                java.util.regex.Matcher.quoteReplacement(to));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> map(Object value) {
        return value instanceof Map ? (Map<String, Object>) value : Collections.<String, Object>emptyMap();
    }
}
