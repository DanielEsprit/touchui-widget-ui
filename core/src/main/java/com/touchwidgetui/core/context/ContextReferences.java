package com.touchwidgetui.core.context;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The reference syntax, <code>${namespace:key}</code>, and replacing references with values. */
public final class ContextReferences {

    /** A namespace: lowercase letter, then lowercase letters, digits, - and _. */
    public static final Pattern NAMESPACE = Pattern.compile("[a-z][a-z0-9_-]{0,63}");

    /** A key: no whitespace, braces or $. */
    public static final Pattern KEY = Pattern.compile("[^{}$\\s]+");

    /** A reference: group 1 is the namespace, group 2 the key. */
    public static final Pattern REFERENCE = Pattern.compile("\\$\\{([a-z][a-z0-9_-]{0,63}):([^{}$\\s]+?)\\}");

    private ContextReferences() {
    }

    /** The reference to a key of a namespace. */
    public static String reference(String namespace, String key) {
        if (namespace == null || !NAMESPACE.matcher(namespace).matches()) {
            throw new IllegalArgumentException("Not a context namespace: " + namespace);
        }
        if (key == null || !KEY.matcher(key).matches()) {
            throw new IllegalArgumentException("Not a context key: " + key);
        }
        return "${" + namespace + ":" + key + "}";
    }

    /** True when the whole text (spaces around it aside) is one reference. */
    public static boolean isReference(String text) {
        return text != null && REFERENCE.matcher(text.trim()).matches();
    }

    /** True when the text may hold a reference (a cheap check before {@link #replace}). */
    public static boolean mayContain(String text) {
        return text != null && text.contains("${");
    }

    /** The namespaces the text refers to, in order. */
    public static Set<String> namespaces(String text) {
        Set<String> out = new LinkedHashSet<>();
        if (mayContain(text)) {
            Matcher m = REFERENCE.matcher(text);
            while (m.find()) {
                out.add(m.group(1));
            }
        }
        return out;
    }

    /**
     * The text with each reference replaced by its value, escaped. A reference whose namespace
     * has no lookup (null) or whose key has no value stays as it is.
     *
     * @param lookups namespace -&gt; its values (asked at most once per namespace)
     */
    public static String replace(String text, Function<String, ValueLookup> lookups, Function<String, String> escape) {
        if (!mayContain(text)) {
            return text;
        }
        Map<String, ValueLookup> asked = new LinkedHashMap<>();
        Matcher m = REFERENCE.matcher(text);
        StringBuffer sb = null;
        while (m.find()) {
            String namespace = m.group(1);
            ValueLookup lookup = asked.computeIfAbsent(namespace, ns -> {
                ValueLookup l = lookups.apply(ns);
                return l == null ? ValueLookup.NONE : l;
            });
            String value = lookup.value(m.group(2));
            if (value == null) {
                continue;
            }
            if (sb == null) {
                sb = new StringBuffer(text.length());
            }
            m.appendReplacement(sb, Matcher.quoteReplacement(escape == null ? value : escape.apply(value)));
        }
        if (sb == null) {
            return text;
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
