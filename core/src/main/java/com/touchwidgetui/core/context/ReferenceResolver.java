package com.touchwidgetui.core.context;

import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Matcher;

/**
 * The values of references for one piece of content: each namespace is asked once, then each
 * reference's transforms run on its value. Get one from {@link ValueContexts#references}.
 */
public final class ReferenceResolver {

    private final Function<String, ValueLookup> lookups;
    private final ValueTransforms transforms;
    private final Supplier<TransformContext> context;
    private final Map<String, ValueLookup> asked = new HashMap<>();
    private TransformContext transformContext;

    public ReferenceResolver(Function<String, ValueLookup> lookups, ValueTransforms transforms, Supplier<TransformContext> context) {
        this.lookups = lookups;
        this.transforms = transforms;
        this.context = context;
    }

    /** The value of one reference (transforms applied), or null when it has none. */
    public String value(ContextReference reference) {
        ValueLookup lookup = asked.computeIfAbsent(reference.namespace(), ns -> {
            ValueLookup l = lookups.apply(ns);
            return l == null ? ValueLookup.NONE : l;
        });
        String value = lookup.value(reference.key());
        if (value == null || reference.transforms().isEmpty()) {
            return value;
        }
        if (transformContext == null) {
            transformContext = context.get();
        }
        return transforms.apply(value, reference.transforms(), transformContext);
    }

    /** The value of a reference written as text, or null (also when it is not a reference). */
    public String value(String reference) {
        ContextReference r = ContextReferences.parse(reference);
        return r == null ? null : value(r);
    }

    /** The text with each reference that has a value replaced by it, escaped; the others stay. */
    public String replace(String text, Function<String, String> escape) {
        return replace(text, escape, null);
    }

    /**
     * The text with each reference that has a value replaced by it, escaped; the others stay.
     *
     * @param unescape undoes the text's own escaping in transform arguments (the page escaped
     *                 <code>|default:&lt;none&gt;</code>), or null
     */
    public String replace(String text, Function<String, String> escape, Function<String, String> unescape) {
        if (!ContextReferences.mayContain(text)) {
            return text;
        }
        Matcher m = ContextReferences.REFERENCE.matcher(text);
        StringBuffer sb = null;
        while (m.find()) {
            ContextReference reference = ContextReferences.of(m);
            String value = value(unescape == null ? reference : reference.withArguments(unescape));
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
