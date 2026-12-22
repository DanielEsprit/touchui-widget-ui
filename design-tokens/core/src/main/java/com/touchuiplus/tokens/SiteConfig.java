package com.touchuiplus.tokens;

import java.util.Collections;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;
import org.apache.sling.api.resource.ValueMap;

import com.touchuiplus.shared.SiteConf;

/**
 * The design tokens a site uses, in its configuration container (the "cq:conf" of its pages;
 * edited in Tools &gt; General &gt; Configuration Browser):
 *
 * <pre>
 * /conf/mysite/settings/twu-design-tokens   designTokenLibrary   "brand"
 *                                           designTokenVersion   "v3" or "latest"
 * </pre>
 *
 * Earlier versions kept the two properties in settings/touch-widget-ui. They are still read from
 * there while the site has no node of its own, and move on the next save.
 */
public final class SiteConfig {

    public static final String NODE = "twu-design-tokens";
    public static final String LEGACY_NODE = "touch-widget-ui";
    public static final String LIBRARY = "designTokenLibrary";
    public static final String VERSION = "designTokenVersion";

    private SiteConfig() {
    }

    /** A site's choice, as stored (empty when there is none). */
    public static final class Values {
        public final String conf;
        public final String library;
        public final String version;

        Values(String conf, String library, String version) {
            this.conf = conf;
            this.library = library == null ? "" : library;
            this.version = version == null || version.isEmpty() ? TokenStore.LATEST : version;
        }

        public boolean hasLibrary() {
            return !library.isEmpty();
        }
    }

    /** The choice of a configuration container (also when it has none: then it is empty). */
    public static Values read(ResourceResolver resolver, String conf) {
        Resource r = conf == null ? null : resolver.getResource(conf + "/settings/" + NODE);
        if (r == null && conf != null) {
            r = resolver.getResource(conf + "/settings/" + LEGACY_NODE);
        }
        if (r == null) {
            return new Values(conf, null, null);
        }
        ValueMap p = r.getValueMap();
        return new Values(conf, p.get(LIBRARY, ""), p.get(VERSION, ""));
    }

    /** The choice of the configuration of a content path, or null when it has no configuration. */
    public static Values forPath(ResourceResolver resolver, String path) {
        String conf = SiteConf.confOf(resolver, path);
        return conf == null ? null : read(resolver, conf);
    }

    /**
     * Save a site's choice. A null argument leaves that setting as it is.
     *
     * @throws IllegalArgumentException not a configuration container, or an unknown library
     */
    public static Values save(ResourceResolver resolver, String conf, String library, String version) throws PersistenceException {
        Resource container = SiteConf.checkConf(resolver, conf);
        Values before = read(resolver, conf);
        String lib = library == null ? before.library : library;
        String ver = version == null ? before.version : version.isEmpty() ? TokenStore.LATEST : version;
        if (!lib.isEmpty() && library != null && TokenStore.library(resolver, lib) == null) {
            throw new IllegalArgumentException("No design token library \"" + lib + "\"");
        }
        if (version != null && !TokenStore.LATEST.equals(ver) && TokenStore.versionName(resolver, lib, ver) == null) {
            throw new IllegalArgumentException("Not a version: " + ver);
        }
        Resource settings = ResourceUtil.getOrCreateResource(resolver, container.getPath() + "/settings",
                Collections.singletonMap("jcr:primaryType", (Object) "sling:Folder"), "sling:Folder", false);
        Resource node = settings.getChild(NODE);
        if (node == null) {
            node = resolver.create(settings, NODE, Collections.singletonMap("jcr:primaryType", (Object) "nt:unstructured"));
        }
        ModifiableValueMap p = properties(node);
        if (lib.isEmpty()) {
            p.remove(LIBRARY);
            p.remove(VERSION);
        } else {
            p.put(LIBRARY, lib);
            p.put(VERSION, ver);
        }
        Resource legacy = settings.getChild(LEGACY_NODE);
        if (legacy != null && legacy.getValueMap().containsKey(LIBRARY)) {
            ModifiableValueMap old = properties(legacy);
            old.remove(LIBRARY);
            old.remove(VERSION);
        }
        resolver.commit();
        return read(resolver, conf);
    }

    private static ModifiableValueMap properties(Resource node) throws PersistenceException {
        ModifiableValueMap p = node.adaptTo(ModifiableValueMap.class);
        if (p == null) {
            throw new PersistenceException("not writable: " + node.getPath());
        }
        return p;
    }
}
