package com.touchuiplus.tokens;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.observation.ResourceChange;
import org.apache.sling.api.resource.observation.ResourceChangeListener;
import org.osgi.service.component.annotations.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The token values a page uses: its site's library and version (see {@link SiteConfig}),
 * flattened once and kept until a library changes.
 *
 * Reads with the caller's resource resolver: on publish the rendering user needs read access
 * to /conf/touch-widget-ui/design-tokens and the site's configuration (everyone can read /conf
 * by default).
 */
@Component(service = { DesignTokenResolver.class, ResourceChangeListener.class },
        property = {
                ResourceChangeListener.PATHS + "=" + TokenStore.ROOT,
                ResourceChangeListener.PATHS + "=glob:/conf/**/settings/twu-design-tokens",
                ResourceChangeListener.PATHS + "=glob:/conf/**/settings/touch-widget-ui",
                ResourceChangeListener.CHANGES + "=ADDED",
                ResourceChangeListener.CHANGES + "=CHANGED",
                ResourceChangeListener.CHANGES + "=REMOVED"
        })
public class DesignTokenResolver implements ResourceChangeListener {

    private static final Logger LOG = LoggerFactory.getLogger(DesignTokenResolver.class);

    /** "library/v3" -&gt; path -&gt; value */
    private final Map<String, Map<String, String>> values = new ConcurrentHashMap<>();
    /** "library/latest" -&gt; "v3" */
    private final Map<String, String> latest = new ConcurrentHashMap<>();

    /** The values of the tokens a content path uses (empty when its site has no library). */
    public Map<String, String> valuesForPath(ResourceResolver resolver, String path) {
        SiteConfig.Values site = SiteConfig.forPath(resolver, path);
        return site == null || !site.hasLibrary() ? Collections.<String, String>emptyMap()
                : valuesFor(resolver, site.library, site.version);
    }

    /** The values of a library version ("latest" for the highest); empty when it does not exist. */
    public Map<String, String> valuesFor(ResourceResolver resolver, String library, String version) {
        String name = TokenStore.LATEST.equals(version) || version == null || version.isEmpty()
                ? latest.computeIfAbsent(library, l -> {
                    String n = TokenStore.versionName(resolver, l, TokenStore.LATEST);
                    return n == null ? "" : n;
                })
                : version;
        if (name.isEmpty()) {
            return Collections.emptyMap();
        }
        String key = library + "/" + name;
        Map<String, String> cached = values.get(key);
        if (cached != null) {
            return cached;
        }
        TokenStore.Version v = TokenStore.version(resolver, library, name);
        if (v == null) {
            return Collections.emptyMap();
        }
        Map<String, String> flat;
        try {
            flat = Collections.unmodifiableMap(DesignTokens.values(DesignTokens.parse(v.tokens)));
        } catch (IllegalArgumentException ex) {
            LOG.warn("Design tokens {} are not valid: {}", key, ex.getMessage());
            flat = Collections.emptyMap();
        }
        values.put(key, flat);
        return flat;
    }

    @Override
    public void onChange(List<ResourceChange> changes) {
        values.clear();
        latest.clear();
    }

    /** Forget everything (tests, and after a write in the same request). */
    public void clear() {
        onChange(Collections.<ResourceChange>emptyList());
    }
}
