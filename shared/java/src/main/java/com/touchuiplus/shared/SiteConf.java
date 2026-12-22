package com.touchuiplus.shared;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ValueMap;

/** Site configurations (/conf containers, as in the Configuration Browser): which one content uses, and what there is. */
public final class SiteConf {

    private static final String CONF_ROOT = "/conf";
    /** Where the products keep their own data; not a site's configuration. */
    private static final String OWN_CONF = "/conf/touch-widget-ui";

    private SiteConf() {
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
