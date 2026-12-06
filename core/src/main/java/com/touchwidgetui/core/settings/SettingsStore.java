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

    /** The stored global settings (empty when nothing was saved or the user cannot read them). */
    public static Map<String, Object> read(ResourceResolver resolver) {
        return read(resolver, PATH);
    }

    /** The settings stored at a path (the global ones, or a site's). */
    public static Map<String, Object> read(ResourceResolver resolver, String path) {
        Resource r = resolver.getResource(path);
        return Settings.read(r == null ? null : r.getValueMap());
    }

    /** True when settings were saved at the path. */
    public static boolean exists(ResourceResolver resolver, String path) {
        return resolver.getResource(path) != null;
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
        save(resolver, PATH, params);
    }

    /** Save settings at a path (the global ones, or a site's: its parent is created as needed). */
    public static void save(ResourceResolver resolver, String path, Map<String, String[]> params) throws PersistenceException {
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
        String parentPath = path.substring(0, path.lastIndexOf('/'));
        String name = path.substring(path.lastIndexOf('/') + 1);
        // the global settings sit in a folder; a site's in its settings/touch-widget-ui node
        Map<String, Object> parentType = Collections.singletonMap("jcr:primaryType",
                (Object) (PATH.equals(path) ? "sling:Folder" : "nt:unstructured"));
        Resource parent = ResourceUtil.getOrCreateResource(resolver, parentPath, parentType, "sling:Folder", false);
        Resource node = parent.getChild(name);
        if (node == null) {
            node = resolver.create(parent, name, Collections.singletonMap("jcr:primaryType", (Object) "nt:unstructured"));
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

    /** Delete every stored global setting. */
    public static void reset(ResourceResolver resolver) throws PersistenceException {
        reset(resolver, PATH);
    }

    /** Delete the settings stored at a path. */
    public static void reset(ResourceResolver resolver, String path) throws PersistenceException {
        Resource r = resolver.getResource(path);
        if (r != null) {
            resolver.delete(r);
            resolver.commit();
        }
    }
}
