package com.touchwidgetui.core.context;

import java.util.Collections;
import java.util.List;

/** A parsed reference: <code>${namespace:key|transform:argument|...}</code>. */
public final class ContextReference {

    private final String namespace;
    private final String key;
    private final List<TransformStep> transforms;

    ContextReference(String namespace, String key, List<TransformStep> transforms) {
        this.namespace = namespace;
        this.key = key;
        this.transforms = Collections.unmodifiableList(transforms);
    }

    public String namespace() {
        return namespace;
    }

    public String key() {
        return key;
    }

    /** The transforms, in the order they run (empty: none). */
    public List<TransformStep> transforms() {
        return transforms;
    }

    /** The reference without its transforms: <code>${namespace:key}</code>. */
    public String base() {
        return "${" + namespace + ":" + key + "}";
    }

    /** The same reference with each transform argument passed through a function (unescaping). */
    ContextReference withArguments(java.util.function.Function<String, String> fn) {
        List<TransformStep> steps = new java.util.ArrayList<>(transforms.size());
        for (TransformStep t : transforms) {
            steps.add(t.argument() == null ? t : TransformStep.unchecked(t.name(), fn.apply(t.argument())));
        }
        return new ContextReference(namespace, key, steps);
    }

    @Override
    public String toString() {
        return ContextReferences.reference(namespace, key, transforms);
    }
}
