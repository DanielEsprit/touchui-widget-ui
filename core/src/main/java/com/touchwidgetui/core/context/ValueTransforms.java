package com.touchwidgetui.core.context;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** The transforms there are: the built-in ones, and any registered as services (they win). */
public final class ValueTransforms {

    private static final Logger LOG = LoggerFactory.getLogger(ValueTransforms.class);

    private static final ValueTransforms BUILT_IN = new ValueTransforms();

    private static final class Entry {
        final ValueTransform transform;
        final int ranking;

        Entry(ValueTransform transform, int ranking) {
            this.transform = transform;
            this.ranking = ranking;
        }
    }

    private final List<Entry> added = new CopyOnWriteArrayList<>();

    /** The built-in transforms only. */
    public static ValueTransforms builtIn() {
        return BUILT_IN;
    }

    /** Add a transform (ranking decides between two of the same name). */
    public void add(ValueTransform transform, int ranking) {
        if (transform.name() == null || !ContextReferences.TRANSFORM_NAME.matcher(transform.name()).matches()) {
            LOG.warn("Ignoring value transform {}: not a name: {}", transform.getClass().getName(), transform.name());
            return;
        }
        added.add(new Entry(transform, ranking));
    }

    public void remove(ValueTransform transform) {
        added.removeIf(e -> e.transform == transform);
    }

    /** The transform of a name, or null. */
    public ValueTransform get(String name) {
        Entry best = null;
        for (Entry e : added) {
            if (e.transform.name().equals(name) && (best == null || e.ranking > best.ranking)) {
                best = e;
            }
        }
        return best != null ? best.transform : BuiltInTransforms.get(name);
    }

    /** Every transform, built-in ones first, one per name. */
    public Collection<ValueTransform> all() {
        Map<String, ValueTransform> out = new LinkedHashMap<>();
        for (ValueTransform t : BuiltInTransforms.all()) {
            out.put(t.name(), get(t.name()));
        }
        for (Entry e : added) {
            out.putIfAbsent(e.transform.name(), get(e.transform.name()));
        }
        return new ArrayList<>(out.values());
    }

    /** The value through each transform in turn; null when one is unknown or cannot apply. */
    public String apply(String value, List<TransformStep> steps, TransformContext context) {
        String out = value;
        for (TransformStep step : steps) {
            ValueTransform t = get(step.name());
            if (t == null) {
                return null;
            }
            try {
                out = t.apply(out, step.argument(), context);
            } catch (RuntimeException ex) {
                LOG.debug("Transform {} failed on '{}'", step, out, ex);
                out = null;
            }
            if (out == null) {
                return null;
            }
        }
        return out;
    }
}
