package com.touchuiplus.core.settings;

import java.util.Collections;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;

import com.touchuiplus.shared.SiteConf;

/**
 * Whether a site uses dialog settings of its own, in its configuration container (the "cq:conf"
 * of its pages; edited in Tools &gt; General &gt; Configuration Browser):
 *
 * <pre>
 * /conf/mysite/settings/touch-widget-ui     dialogSettings   true: the dialogs use the site's own settings below
 *     dialog                                the site's dialog settings (same properties as
 *                                           /conf/touch-widget-ui/settings)
 * </pre>
 */
public final class SiteSettings {

    public static final String NODE = "touch-widget-ui";
    public static final String ENABLED = "dialogSettings";

    /** The configuration container. */
    public final String conf;
    /** The site's own settings are switched on. */
    public final boolean enabled;

    private SiteSettings(String conf, boolean enabled) {
        this.conf = conf;
        this.enabled = enabled;
    }

    /** Where the site's own dialog settings are kept. */
    public String path() {
        return conf + "/settings/" + NODE + "/dialog";
    }

    /** True when the site has settings of its own (switched on or not). */
    public boolean exist(ResourceResolver resolver) {
        return SettingsStore.exists(resolver, path());
    }

    public static SiteSettings read(ResourceResolver resolver, String conf) {
        Resource r = resolver.getResource(conf + "/settings/" + NODE);
        return new SiteSettings(conf, r != null && r.getValueMap().get(ENABLED, false));
    }

    /** For the configuration of a content path, or null when it has no configuration. */
    public static SiteSettings forPath(ResourceResolver resolver, String path) {
        String conf = SiteConf.confOf(resolver, path);
        return conf == null ? null : read(resolver, conf);
    }

    /**
     * Switch a site's own settings on or off (they are kept when switched off).
     *
     * @throws IllegalArgumentException not a configuration container
     */
    public static SiteSettings enable(ResourceResolver resolver, String conf, boolean enabled) throws PersistenceException {
        Resource container = SiteConf.checkConf(resolver, conf);
        Resource settings = ResourceUtil.getOrCreateResource(resolver, container.getPath() + "/settings",
                Collections.singletonMap("jcr:primaryType", (Object) "sling:Folder"), "sling:Folder", false);
        Resource node = settings.getChild(NODE);
        if (node == null) {
            node = resolver.create(settings, NODE, Collections.singletonMap("jcr:primaryType", (Object) "nt:unstructured"));
        }
        ModifiableValueMap p = node.adaptTo(ModifiableValueMap.class);
        if (p == null) {
            throw new PersistenceException("not writable: " + node.getPath());
        }
        p.put(ENABLED, enabled);
        resolver.commit();
        return read(resolver, conf);
    }
}
