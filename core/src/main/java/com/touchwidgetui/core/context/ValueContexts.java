package com.touchwidgetui.core.context;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicy;
import org.osgi.service.component.annotations.ReferencePolicyOption;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Every registered {@link ValueContext}, by namespace. Contexts come and go with their bundles;
 * for a namespace registered twice, the higher <code>service.ranking</code> wins.
 */
@Component(service = ValueContexts.class)
public class ValueContexts {

    private static final Logger LOG = LoggerFactory.getLogger(ValueContexts.class);

    private static final class Entry {
        final ValueContext context;
        final int ranking;
        final long id;

        Entry(ValueContext context, int ranking, long id) {
            this.context = context;
            this.ranking = ranking;
            this.id = id;
        }
    }

    private static final String SERVICE_RANKING = "service.ranking";
    private static final String SERVICE_ID = "service.id";

    private final List<Entry> entries = new CopyOnWriteArrayList<>();

    private final ValueTransforms transforms = new ValueTransforms();

    @Reference(service = ValueTransform.class, cardinality = ReferenceCardinality.MULTIPLE,
            policy = ReferencePolicy.DYNAMIC, policyOption = ReferencePolicyOption.GREEDY)
    protected void bindTransform(ValueTransform transform, Map<String, Object> props) {
        Object ranking = props.get(SERVICE_RANKING);
        transforms.add(transform, ranking instanceof Integer ? (Integer) ranking : 0);
    }

    protected void unbindTransform(ValueTransform transform) {
        transforms.remove(transform);
    }

    /** The transforms (built-in and registered). */
    public ValueTransforms transforms() {
        return transforms;
    }

    @Reference(service = ValueContext.class, cardinality = ReferenceCardinality.MULTIPLE,
            policy = ReferencePolicy.DYNAMIC, policyOption = ReferencePolicyOption.GREEDY)
    protected void bindContext(ValueContext context, Map<String, Object> props) {
        String ns = context.namespace();
        if (ns == null || !ContextReferences.NAMESPACE.matcher(ns).matches()) {
            LOG.warn("Ignoring value context {}: not a namespace: {}", context.getClass().getName(), ns);
            return;
        }
        Object ranking = props.get(SERVICE_RANKING);
        Object id = props.get(SERVICE_ID);
        entries.add(new Entry(context, ranking instanceof Integer ? (Integer) ranking : 0, id instanceof Long ? (Long) id : 0L));
    }

    protected void unbindContext(ValueContext context) {
        entries.removeIf(e -> e.context == context);
    }

    /** Add one without OSGi (tests). */
    public void add(ValueContext context, int ranking) {
        bindContext(context, java.util.Collections.<String, Object>singletonMap(SERVICE_RANKING, ranking));
    }

    /** The context of a namespace, or null. */
    public ValueContext get(String namespace) {
        Entry best = null;
        for (Entry e : entries) {
            if (e.context.namespace().equals(namespace) && (best == null || e.ranking > best.ranking
                    || (e.ranking == best.ranking && e.id < best.id))) {
                best = e;
            }
        }
        return best == null ? null : best.context;
    }

    /** One context per namespace, sorted by title. */
    public List<ValueContext> all() {
        Map<String, ValueContext> byNs = new java.util.TreeMap<>();
        for (Entry e : entries) {
            byNs.putIfAbsent(e.context.namespace(), get(e.context.namespace()));
        }
        List<ValueContext> out = new ArrayList<>(byNs.values());
        out.sort(Comparator.comparing(ValueContext::title, String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    /** True when some context may have values for the content (see {@link ValueContext#isActive}). */
    public boolean anyActive(ResourceResolver resolver, String path) {
        Collection<ValueContext> all = all();
        for (ValueContext c : all) {
            try {
                if (c.isActive(resolver, path)) {
                    return true;
                }
            } catch (RuntimeException ex) {
                LOG.warn("Value context {} failed for {}", c.namespace(), path, ex);
            }
        }
        return false;
    }

    /**
     * The values of references for one piece of content, with every transform and the content's
     * locale (its page's language): <code>references(resolver, path).replace(text, escape)</code>.
     */
    public ReferenceResolver references(ResourceResolver resolver, String path) {
        return new ReferenceResolver(lookups(resolver, path), transforms, () -> new TransformContext(localeOf(resolver, path), path));
    }

    /** The language of the page the content is on; English for /conf and anything else. */
    static java.util.Locale localeOf(ResourceResolver resolver, String path) {
        if (resolver == null || path == null || !path.startsWith("/content/")) {
            return java.util.Locale.ENGLISH;
        }
        try {
            com.day.cq.wcm.api.PageManager pages = resolver.adaptTo(com.day.cq.wcm.api.PageManager.class);
            org.apache.sling.api.resource.Resource r = null;
            for (String p = path; r == null && p.lastIndexOf('/') > 0; p = p.substring(0, p.lastIndexOf('/'))) {
                r = resolver.getResource(p);
            }
            com.day.cq.wcm.api.Page page = pages == null || r == null ? null : pages.getContainingPage(r);
            return page == null ? java.util.Locale.ENGLISH : page.getLanguage(false);
        } catch (RuntimeException ex) {
            return java.util.Locale.ENGLISH;
        }
    }

    /** A namespace -&gt; values function for one piece of content (each context asked once, failures logged). */
    public java.util.function.Function<String, ValueLookup> lookups(ResourceResolver resolver, String path) {
        return ns -> {
            ValueContext c = get(ns);
            if (c == null) {
                return null;
            }
            try {
                return c.lookup(resolver, path);
            } catch (RuntimeException ex) {
                LOG.warn("Value context {} failed for {}", ns, path, ex);
                return ValueLookup.NONE;
            }
        };
    }
}
