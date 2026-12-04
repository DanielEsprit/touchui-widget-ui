package com.touchwidgetui.core.dialog;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ValueMap;

/**
 * What an ACS Commons parameterised include changes in the tree it includes:
 * <ul>
 *   <li>placeholders in property values, filled from the include's "parameters" child:
 *       <code>${{name}}</code>, <code>${{name:default}}</code>, and typed
 *       <code>${{(Boolean)name:false}}</code> (Boolean, Long, Integer, Double) when the
 *       placeholder is the whole value</li>
 *   <li>"namespace": field names starting with "./" are moved under it ("./title" becomes
 *       "./ns/title"); nested includes stack their namespaces</li>
 * </ul>
 * Plain Granite includes have neither, so they pass the enclosing scope through unchanged.
 */
final class IncludeScope {

    static final IncludeScope NONE = new IncludeScope(Collections.emptyMap(), "", false);

    private static final Pattern PLACEHOLDER =
            Pattern.compile("\\$\\{\\{(?:\\((\\w+)\\))?([\\w.:-]+?)(?::([^}]*))?\\}\\}");

    private final Map<String, Object> parameters;
    private final String namespace;
    /** inside a parameterised include: placeholders are resolved, defaults included */
    private final boolean active;

    private IncludeScope(Map<String, Object> parameters, String namespace, boolean active) {
        this.parameters = parameters;
        this.namespace = namespace;
        this.active = active;
    }

    boolean isEmpty() {
        return !active;
    }

    /** The scope inside an include node: its parameters on top of ours, its namespace below ours. */
    IncludeScope enter(Resource include) {
        ValueMap props = include.getValueMap();
        Map<String, Object> params = new LinkedHashMap<>(parameters);
        Resource paramNode = include.getChild("parameters");
        if (paramNode != null) {
            for (Map.Entry<String, Object> e : paramNode.getValueMap().entrySet()) {
                if (!e.getKey().startsWith("jcr:")) {
                    params.put(e.getKey(), resolve(e.getValue()));
                }
            }
        }
        String ns = resolveString(props.get("namespace", ""));
        String nested = namespace;
        if (!ns.isEmpty()) {
            nested = nested.isEmpty() ? ns : nested + "/" + ns;
        }
        return new IncludeScope(params, nested, true);
    }

    /** A property value as seen inside this scope. */
    Object apply(String key, Object value) {
        if (isEmpty()) {
            return value;
        }
        Object resolved = resolve(value);
        if ("name".equals(key) && resolved instanceof String && !namespace.isEmpty()) {
            String name = (String) resolved;
            if (name.startsWith("./")) {
                return "./" + namespace + "/" + name.substring(2);
            }
        }
        return resolved;
    }

    private Object resolve(Object value) {
        if (value instanceof String) {
            return resolveValue((String) value);
        }
        if (value instanceof String[]) {
            String[] in = (String[]) value;
            String[] out = new String[in.length];
            for (int i = 0; i < in.length; i++) {
                out[i] = resolveString(in[i]);
            }
            return out;
        }
        return value;
    }

    /** A value that is exactly one placeholder keeps the parameter's type (or the cast's). */
    private Object resolveValue(String value) {
        Matcher m = PLACEHOLDER.matcher(value);
        if (m.matches()) {
            Object v = lookup(m.group(2), m.group(3));
            return cast(v, m.group(1));
        }
        return resolveString(value);
    }

    private String resolveString(String value) {
        if (value == null || !value.contains("${{")) {
            return value;
        }
        Matcher m = PLACEHOLDER.matcher(value);
        StringBuffer out = new StringBuffer();
        while (m.find()) {
            Object v = lookup(m.group(2), m.group(3));
            m.appendReplacement(out, Matcher.quoteReplacement(v == null ? "" : String.valueOf(v)));
        }
        m.appendTail(out);
        return out.toString();
    }

    private Object lookup(String name, String fallback) {
        Object v = parameters.get(name);
        return v != null ? v : fallback;
    }

    private static Object cast(Object v, String type) {
        if (type == null || v == null) {
            return v == null ? "" : v;
        }
        String s = String.valueOf(v).trim();
        try {
            switch (type) {
                case "Boolean":
                    return Boolean.valueOf(s);
                case "Long":
                    return Long.valueOf(s);
                case "Integer":
                    return Integer.valueOf(s);
                case "Double":
                    return Double.valueOf(s);
                default:
                    return s;
            }
        } catch (NumberFormatException e) {
            return s;
        }
    }
}
