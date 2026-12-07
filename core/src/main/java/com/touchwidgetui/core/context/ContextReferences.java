package com.touchwidgetui.core.context;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The reference syntax and replacing references with values.
 *
 * <pre>
 * ${namespace:key}                              the value
 * ${namespace:key|transform}                    the value, transformed
 * ${namespace:key|transform:argument|other}     transforms run left to right
 *
 * ${page:lastModified|date:d MMM yyyy}          6 Dec 2026
 * ${page:jcr:description|default:No description|truncate:80}
 * </pre>
 *
 * A transform's name is a lowercase letter, then letters, digits, - and _. Its argument is
 * everything after the first ':' up to the next '|' or '}' (spaces included; no '{', '}', '$' or
 * '|'). See {@link ValueTransform}.
 */
public final class ContextReferences {

    /** A namespace: lowercase letter, then lowercase letters, digits, - and _. */
    public static final Pattern NAMESPACE = Pattern.compile("[a-z][a-z0-9_-]{0,63}");

    /** A key: no whitespace, braces, $ or |. */
    public static final Pattern KEY = Pattern.compile("[^{}$\\s|]+");

    /** A transform's name. */
    public static final Pattern TRANSFORM_NAME = Pattern.compile("[a-z][a-zA-Z0-9_-]{0,63}");

    /** A transform's argument: no braces, $ or |. */
    public static final Pattern TRANSFORM_ARGUMENT = Pattern.compile("[^{}$|]*");

    /** One transform of a chain: group 1 the name, group 2 the argument (null: none). */
    static final Pattern TRANSFORM = Pattern.compile("\\|([a-z][a-zA-Z0-9_-]{0,63})(?::([^{}$|]*))?");

    /**
     * A reference: group 1 is the namespace, group 2 the key, group 3 the transforms
     * (<code>|name:argument|name</code>, empty when there are none).
     */
    public static final Pattern REFERENCE = Pattern.compile(
            "\\$\\{([a-z][a-z0-9_-]{0,63}):([^{}$\\s|]+)((?:\\|[a-z][a-zA-Z0-9_-]{0,63}(?::[^{}$|]*)?)*)\\}");

    private ContextReferences() {
    }

    /** The reference to a key of a namespace. */
    public static String reference(String namespace, String key) {
        return reference(namespace, key, Collections.<TransformStep>emptyList());
    }

    /** The reference to a key of a namespace, with transforms. */
    public static String reference(String namespace, String key, List<TransformStep> transforms) {
        if (namespace == null || !NAMESPACE.matcher(namespace).matches()) {
            throw new IllegalArgumentException("Not a context namespace: " + namespace);
        }
        if (key == null || !KEY.matcher(key).matches()) {
            throw new IllegalArgumentException("Not a context key: " + key);
        }
        StringBuilder sb = new StringBuilder("${").append(namespace).append(':').append(key);
        for (TransformStep t : transforms) {
            sb.append(t);
        }
        return sb.append('}').toString();
    }

    /** True when the whole text (spaces around it aside) is one reference. */
    public static boolean isReference(String text) {
        return text != null && REFERENCE.matcher(text.trim()).matches();
    }

    /** True when the text may hold a reference (a cheap check before {@link #replace}). */
    public static boolean mayContain(String text) {
        return text != null && text.contains("${");
    }

    /** The reference a text is (spaces around it aside), or null. */
    public static ContextReference parse(String text) {
        if (text == null) {
            return null;
        }
        Matcher m = REFERENCE.matcher(text.trim());
        return m.matches() ? of(m) : null;
    }

    /** The references in a text, in order. */
    public static List<ContextReference> all(String text) {
        List<ContextReference> out = new ArrayList<>();
        if (mayContain(text)) {
            Matcher m = REFERENCE.matcher(text);
            while (m.find()) {
                out.add(of(m));
            }
        }
        return out;
    }

    static ContextReference of(Matcher m) {
        List<TransformStep> steps = new ArrayList<>();
        Matcher t = TRANSFORM.matcher(m.group(3) == null ? "" : m.group(3));
        while (t.find()) {
            steps.add(new TransformStep(t.group(1), t.group(2)));
        }
        return new ContextReference(m.group(1), m.group(2), steps);
    }

    /** The namespaces the text refers to, in order. */
    public static Set<String> namespaces(String text) {
        Set<String> out = new LinkedHashSet<>();
        for (ContextReference r : all(text)) {
            out.add(r.namespace());
        }
        return out;
    }

    /**
     * The text with each reference replaced by its value, escaped, with the built-in transforms
     * (English). A reference whose namespace has no lookup (null), whose key has no value, or
     * whose transforms fail stays as it is. Code with the registry at hand uses
     * {@link ValueContexts#references} instead: it has every transform and the content's locale.
     *
     * @param lookups namespace -&gt; its values (asked at most once per namespace)
     */
    public static String replace(String text, Function<String, ValueLookup> lookups, Function<String, String> escape) {
        if (!mayContain(text)) {
            return text;
        }
        return new ReferenceResolver(lookups, ValueTransforms.builtIn(), () -> new TransformContext(Locale.ENGLISH, null))
                .replace(text, escape);
    }
}
