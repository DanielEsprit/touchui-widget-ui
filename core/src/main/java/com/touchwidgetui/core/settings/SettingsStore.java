package com.touchwidgetui.core.settings;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;

/** Reads and writes the settings node with the caller's resource resolver. */
public final class SettingsStore {

    public static final String PATH = Settings.PATH;

    private SettingsStore() {
    }

    /** The stored settings (empty when nothing was saved or the user cannot read them). */
    public static Map<String, Object> read(ResourceResolver resolver) {
        Resource r = resolver.getResource(PATH);
        return Settings.read(r == null ? null : r.getValueMap());
    }

    /** The editor rules for these settings, with component groups resolved to resource types. */
    public static Map<String, List<String>> editorRules(ResourceResolver resolver, Map<String, Object> settings) {
        Map<String, List<String>> groups = Settings.usesGroups(settings)
                ? ComponentIndex.groups(ComponentIndex.list(resolver))
                : Collections.<String, List<String>>emptyMap();
        return Settings.editorRules(settings, groups);
    }

    /**
     * Save the submitted settings. Only known settings are touched; a setting that is submitted
     * empty is removed (back to its default), one that is not submitted is left as it is.
     *
     * @throws IllegalArgumentException a value is invalid (nothing is saved)
     * @throws PersistenceException     the user cannot write the settings
     */
    public static void save(ResourceResolver resolver, Map<String, String[]> params) throws PersistenceException {
        Map<String, Object> set = new HashMap<>();
        for (Map.Entry<String, Settings.Kind> e : Settings.KEYS.entrySet()) {
            String[] values = params.get(e.getKey());
            if (values == null) {
                values = params.get(e.getKey() + "[]");
            }
            if (values != null) {
                set.put(e.getKey(), Settings.parse(e.getKey(), e.getValue(), values));
            }
        }
        Map<String, Object> folder = Collections.singletonMap("jcr:primaryType", (Object) "sling:Folder");
        Resource parent = ResourceUtil.getOrCreateResource(resolver, PATH.substring(0, PATH.lastIndexOf('/')), folder, "sling:Folder", false);
        Resource node = parent.getChild("settings");
        if (node == null) {
            node = resolver.create(parent, "settings", Collections.singletonMap("jcr:primaryType", (Object) "nt:unstructured"));
        }
        ModifiableValueMap props = node.adaptTo(ModifiableValueMap.class);
        if (props == null) {
            throw new PersistenceException("not writable");
        }
        for (Map.Entry<String, Object> e : set.entrySet()) {
            if (e.getValue() == null) {
                props.remove(e.getKey());
            } else {
                props.put(e.getKey(), e.getValue());
            }
        }
        resolver.commit();
    }

    /** Delete every stored setting. */
    public static void reset(ResourceResolver resolver) throws PersistenceException {
        Resource r = resolver.getResource(PATH);
        if (r != null) {
            resolver.delete(r);
            resolver.commit();
        }
    }
}
