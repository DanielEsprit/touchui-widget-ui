package com.touchwidgetui.core.tokens;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;
import org.apache.sling.api.resource.ValueMap;

/**
 * The Touch X Widget - UI configuration of a site, in its configuration container (the
 * "cq:conf" of its pages; edited in Tools &gt; General &gt; Configuration Browser):
 *
 * <pre>
 * /conf/mysite/settings/touch-widget-ui     designTokenLibrary   "brand"
 *                                           designTokenVersion   "v3" or "latest"
 *                                           dialogSettings       true: the dialogs use this
 *                                                                site's own settings below
 *     dialog                                the site's dialog settings (same properties as
 *                                           /conf/touch-widget-ui/settings)
 * </pre>
 */
public final class SiteConfig {

    public static final String BUCKET = "settings/touch-widget-ui";
    public static final String DIALOG = "dialog";
    public static final String LIBRARY = "designTokenLibrary";
    public static final String VERSION = "designTokenVersion";
    public static final String DIALOG_SETTINGS = "dialogSettings";

    private static final String CONF_ROOT = "/conf";
    /** Holds the libraries and the global settings: not a site configuration. */
    private static final String OWN_CONF = "/conf/touch-widget-ui";

    private SiteConfig() {
    }

    /** A site's setting, as stored (empty values when there is none). */
    public static final class Values {
        public final String conf;
        public final String library;
        public final String version;
        public final boolean dialogSettings;

        Values(String conf, String library, String version, boolean dialogSettings) {
            this.conf = conf;
            this.library = library == null ? "" : library;
            this.version = version == null || version.isEmpty() ? TokenStore.LATEST : version;
            this.dialogSettings = dialogSettings;
        }

        public boolean hasLibrary() {
            return !library.isEmpty();
        }

        /** Where the site's own dialog settings are kept. */
        public String dialogSettingsPath() {
            return conf + "/" + BUCKET + "/" + DIALOG;
        }
    }

    /**
     * The configuration container of a content path: the nearest "cq:conf" (or "sling:configRef")
     * on the resource, its jcr:content, or an ancestor. Null when there is none.
     */
    public static String confOf(ResourceResolver resolver, String path) {
        if (path == null || !path.startsWith("/")) {
            return null;
        }
        String p = path;
        // a path that does not exist (a selector or suffix left on it): start from the closest existing one
        Resource r = resolver.getResource(p);
        while (r == null && p.lastIndexOf('/') > 0) {
            p = p.substring(0, p.lastIndexOf('/'));
            r = resolver.getResource(p);
        }
        for (; r != null; r = r.getParent()) {
            String conf = confProperty(r.getValueMap());
            if (conf == null) {
                Resource content = r.getChild("jcr:content");
                conf = content == null ? null : confProperty(content.getValueMap());
            }
            if (conf != null && conf.startsWith(CONF_ROOT + "/")) {
                return conf;
            }
        }
        return null;
    }

    private static String confProperty(ValueMap p) {
        String conf = p.get("cq:conf", String.class);
        if (conf == null || conf.isEmpty()) {
            conf = p.get("sling:configRef", String.class);
        }
        return conf == null || conf.isEmpty() ? null : conf;
    }

    /** The settings of a configuration container (also when it has none: then they are empty). */
    public static Values read(ResourceResolver resolver, String conf) {
        Resource r = conf == null ? null : resolver.getResource(conf + "/" + BUCKET);
        if (r == null) {
            return new Values(conf, null, null, false);
        }
        ValueMap p = r.getValueMap();
        return new Values(conf, p.get(LIBRARY, ""), p.get(VERSION, ""), p.get(DIALOG_SETTINGS, false));
    }

    /** The settings of the configuration of a content path, or null when it has no configuration. */
    public static Values forPath(ResourceResolver resolver, String path) {
        String conf = confOf(resolver, path);
        return conf == null ? null : read(resolver, conf);
    }

    /**
     * Save a site's settings. A null argument leaves that setting as it is.
     *
     * @throws IllegalArgumentException not a configuration container, or an unknown library
     */
    public static Values save(ResourceResolver resolver, String conf, String library, String version, Boolean dialogSettings)
            throws PersistenceException {
        Resource container = checkConf(resolver, conf);
        if (library != null && !library.isEmpty() && TokenStore.library(resolver, library) == null) {
            throw new IllegalArgumentException("No design token library \"" + library + "\"");
        }
        if (version != null && !version.isEmpty() && !TokenStore.LATEST.equals(version)
                && TokenStore.versionName(resolver, library == null ? read(resolver, conf).library : library, version) == null) {
            throw new IllegalArgumentException("Not a version: " + version);
        }
        Resource settings = ResourceUtil.getOrCreateResource(resolver, container.getPath() + "/settings",
                Collections.singletonMap("jcr:primaryType", (Object) "sling:Folder"), "sling:Folder", false);
        Resource node = settings.getChild("touch-widget-ui");
        if (node == null) {
            node = resolver.create(settings, "touch-widget-ui", Collections.singletonMap("jcr:primaryType", (Object) "nt:unstructured"));
        }
        ModifiableValueMap p = node.adaptTo(ModifiableValueMap.class);
        if (p == null) {
            throw new PersistenceException("not writable: " + node.getPath());
        }
        set(p, LIBRARY, library);
        set(p, VERSION, version == null ? null : (version.isEmpty() ? TokenStore.LATEST : version));
        if (library != null && library.isEmpty()) {
            p.remove(VERSION);
        }
        if (dialogSettings != null) {
            p.put(DIALOG_SETTINGS, dialogSettings);
        }
        resolver.commit();
        return read(resolver, conf);
    }

    private static void set(ModifiableValueMap p, String key, String value) {
        if (value == null) {
            return;
        }
        if (value.isEmpty()) {
            p.remove(key);
        } else {
            p.put(key, value);
        }
    }

    /** The configuration containers under /conf the user can read (their path and title), by title. */
    public static List<Map<String, String>> containers(ResourceResolver resolver) {
        List<Map<String, String>> out = new ArrayList<>();
        Resource root = resolver.getResource(CONF_ROOT);
        if (root == null) {
            return out;
        }
        for (Resource conf : root.getChildren()) {
            if (conf.getPath().equals(OWN_CONF) || conf.getName().startsWith("rep:") || conf.getName().equals("jcr:content")) {
                continue;
            }
            collectContainers(conf, out, 0);
        }
        out.sort(Comparator.comparing(m -> m.get("path")));
        return out;
    }

    /** A container is a folder with a "settings" child; nested ones (/conf/site/en) are listed too. */
    private static void collectContainers(Resource r, List<Map<String, String>> out, int depth) {
        if (r.getChild("settings") != null || depth == 0) {
            Map<String, String> m = new LinkedHashMap<>();
            m.put("path", r.getPath());
            m.put("title", r.getValueMap().get("jcr:title", r.getName()));
            out.add(m);
        }
        if (depth < 2) {
            for (Resource child : r.getChildren()) {
                String type = child.getResourceType();
                if (!"settings".equals(child.getName()) && !child.getName().contains(":")
                        && ("sling:Folder".equals(type) || "nt:folder".equals(type) || "sling:OrderedFolder".equals(type))
                        && child.getChild("settings") != null) {
                    collectContainers(child, out, depth + 1);
                }
            }
        }
    }

    /** The resource of a configuration container, after checking it is one. */
    public static Resource checkConf(ResourceResolver resolver, String conf) {
        if (conf == null || !conf.startsWith(CONF_ROOT + "/") || conf.equals(OWN_CONF) || conf.startsWith(OWN_CONF + "/")
                || conf.contains("..")) {
            throw new IllegalArgumentException("Not a configuration container: " + conf);
        }
        Resource r = resolver.getResource(conf);
        if (r == null) {
            throw new IllegalArgumentException("No configuration " + conf);
        }
        return r;
    }
}
