package com.touchuiplus.core.settings;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;

import com.touchuiplus.shared.SiteConf;

/**
 * The dialog design a site uses, in its configuration container (the "cq:conf" of its pages;
 * chosen in Tools &gt; General &gt; Configuration Browser &gt; Properties):
 *
 * <pre>
 * /conf/mysite/settings/touch-widget-ui     dialogDesign   the id of a design (see {@link DialogDesigns})
 * </pre>
 *
 * A configuration without a design follows the ones above it (/conf/mysite/en, /conf/mysite), then
 * /conf/global; when none has one, the built-in design applies.
 */
public final class SiteSettings {

    public static final String NODE = "touch-widget-ui";
    public static final String DESIGN = "dialogDesign";
    static final String GLOBAL = "/conf/global";

    private SiteSettings() {
    }

    /** The design id a configuration has chosen itself; empty when it has not. */
    public static String chosen(ResourceResolver resolver, String conf) {
        Resource r = resolver.getResource(conf + "/settings/" + NODE);
        return r == null ? "" : r.getValueMap().get(DESIGN, "");
    }

    /** The design in effect for a content path, or null for the built-in one. A design that was removed counts as not chosen. */
    public static DialogDesigns.Design forPath(ResourceResolver resolver, String path) {
        String conf = SiteConf.confOf(resolver, path);
        while (conf != null && conf.startsWith("/conf/")) {
            DialogDesigns.Design design = DialogDesigns.get(resolver, chosen(resolver, conf));
            if (design != null) {
                return design;
            }
            conf = conf.substring(0, conf.lastIndexOf('/'));
        }
        return DialogDesigns.get(resolver, chosen(resolver, GLOBAL));
    }

    /** The configurations (path, title) that have chosen a design. */
    public static List<Map<String, String>> using(ResourceResolver resolver, String design) {
        List<Map<String, String>> out = new ArrayList<>();
        for (Map<String, String> c : SiteConf.containers(resolver)) {
            if (design.equals(chosen(resolver, c.get("path")))) {
                out.add(c);
            }
        }
        return out;
    }

    /**
     * Choose a configuration's design (empty: none of its own).
     *
     * @throws IllegalArgumentException not a configuration container, or no such design
     */
    public static void choose(ResourceResolver resolver, String conf, String design) throws PersistenceException {
        Resource container = SiteConf.checkConf(resolver, conf);
        String id = design == null ? "" : design.trim();
        if (!id.isEmpty() && DialogDesigns.get(resolver, id) == null) {
            throw new IllegalArgumentException("No dialog design \"" + id + "\"");
        }
        if (id.isEmpty() && chosen(resolver, conf).isEmpty()) {
            return;
        }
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
        if (id.isEmpty()) {
            p.remove(DESIGN);
        } else {
            p.put(DESIGN, id);
        }
        resolver.commit();
    }
}
