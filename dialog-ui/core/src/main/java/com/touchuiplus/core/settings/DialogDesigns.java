package com.touchuiplus.core.settings;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;
import org.apache.sling.api.resource.ValueMap;

/**
 * The dialog designs: named sets of dialog settings (see {@link Settings}), created in
 * Tools &gt; Touch UI + Plus &gt; Dialog Designs and chosen per site in the Configuration Browser
 * (see {@link SiteSettings}).
 *
 * <pre>
 * /conf/touch-widget-ui/dialog-designs         sling:Folder
 *     brand                                    a design: jcr:title, and one property per setting that is not at its default
 * </pre>
 *
 * Everything runs with the caller's resource resolver.
 */
public final class DialogDesigns {

    public static final String ROOT = "/conf/touch-widget-ui/dialog-designs";
    static final int MAX_TITLE = 100;
    private static final Pattern ID = Pattern.compile("[a-z0-9][a-z0-9_-]{0,63}");

    /** One design (without its settings: {@link #settings}). */
    public static final class Design {
        public final String id;
        public final String title;
        public final Calendar modified;
        public final String modifiedBy;

        Design(Resource r) {
            ValueMap p = r.getValueMap();
            this.id = r.getName();
            this.title = p.get("jcr:title", r.getName());
            this.modified = p.get("jcr:lastModified", Calendar.class);
            this.modifiedBy = p.get("jcr:lastModifiedBy", "");
        }

        public String path() {
            return ROOT + "/" + id;
        }
    }

    private DialogDesigns() {
    }

    /** Every design the user can read, by title. */
    public static List<Design> list(ResourceResolver resolver) {
        List<Design> out = new ArrayList<>();
        Resource root = resolver.getResource(ROOT);
        if (root != null) {
            for (Resource r : root.getChildren()) {
                if (ID.matcher(r.getName()).matches()) {
                    out.add(new Design(r));
                }
            }
        }
        out.sort(Comparator.comparing((Design d) -> d.title.toLowerCase(Locale.ROOT)).thenComparing(d -> d.id));
        return out;
    }

    /** One design, or null. */
    public static Design get(ResourceResolver resolver, String id) {
        Resource r = resource(resolver, id);
        return r == null ? null : new Design(r);
    }

    /** A design's stored settings, typed, without defaults (empty when there is no such design). */
    public static Map<String, Object> settings(ResourceResolver resolver, String id) {
        Resource r = resource(resolver, id);
        return Settings.read(r == null ? null : r.getValueMap());
    }

    /**
     * Create a design, with every setting at its default. Its id is made from the title.
     *
     * @throws IllegalArgumentException no title, or one that is in use
     */
    public static Design create(ResourceResolver resolver, String title) throws PersistenceException {
        String name = checkTitle(resolver, title, null);
        Resource root = ResourceUtil.getOrCreateResource(resolver, ROOT,
                Collections.singletonMap("jcr:primaryType", (Object) "sling:Folder"), "sling:Folder", false);
        String base = slug(name);
        String id = base;
        for (int i = 2; root.getChild(id) != null; i++) {
            id = base + "-" + i;
        }
        Map<String, Object> props = new HashMap<>();
        props.put("jcr:primaryType", "nt:unstructured");
        props.put("jcr:title", name);
        props.put("jcr:lastModified", Calendar.getInstance());
        props.put("jcr:lastModifiedBy", resolver.getUserID());
        Resource created = resolver.create(root, id, props);
        resolver.commit();
        return new Design(created);
    }

    /** Change a design's title (its id stays, so the sites that use it keep it). */
    public static void rename(ResourceResolver resolver, String id, String title) throws PersistenceException {
        Resource r = existing(resolver, id);
        String name = checkTitle(resolver, title, id);
        ModifiableValueMap p = writable(r);
        p.put("jcr:title", name);
        touch(resolver, p);
        resolver.commit();
    }

    /**
     * Save the submitted settings. Only known settings are touched; a setting that is submitted
     * empty is removed (back to its default), one that is not submitted is left as it is.
     *
     * @throws IllegalArgumentException no such design, or an invalid value (nothing is saved)
     * @throws PersistenceException     the user cannot write the design
     */
    public static void save(ResourceResolver resolver, String id, Map<String, String[]> params) throws PersistenceException {
        Resource r = existing(resolver, id);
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
        ModifiableValueMap p = writable(r);
        for (Map.Entry<String, Object> e : set.entrySet()) {
            if (e.getValue() == null) {
                p.remove(e.getKey());
            } else {
                p.put(e.getKey(), e.getValue());
            }
        }
        touch(resolver, p);
        resolver.commit();
    }

    /** Put every setting of a design back to its default. */
    public static void reset(ResourceResolver resolver, String id) throws PersistenceException {
        ModifiableValueMap p = writable(existing(resolver, id));
        for (String key : Settings.KEYS.keySet()) {
            p.remove(key);
        }
        touch(resolver, p);
        resolver.commit();
    }

    /**
     * Delete a design no site uses.
     *
     * @throws IllegalArgumentException no such design, or a site uses it
     */
    public static void delete(ResourceResolver resolver, String id) throws PersistenceException {
        Resource r = existing(resolver, id);
        List<String> sites = new ArrayList<>();
        for (Map<String, String> site : SiteSettings.using(resolver, id)) {
            sites.add(site.get("title"));
        }
        if (!sites.isEmpty()) {
            throw new IllegalArgumentException("Used by " + String.join(", ", sites) + ": choose another design there first");
        }
        resolver.delete(r);
        resolver.commit();
    }

    /** The editor rules for these settings, with component groups resolved to resource types. */
    public static Map<String, List<String>> editorRules(ResourceResolver resolver, Map<String, Object> settings) {
        Map<String, List<String>> groups = Settings.usesGroups(settings)
                ? ComponentIndex.groups(ComponentIndex.list(resolver))
                : Collections.<String, List<String>>emptyMap();
        return Settings.editorRules(settings, groups);
    }

    /** "Brand  Größe 2" -&gt; "brand-grosse-2" */
    static String slug(String title) {
        String s = Normalizer.normalize(title.replace("ß", "ss"), Normalizer.Form.NFD).replaceAll("\\p{M}+", "")
                .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (s.length() > 50) {
            s = s.substring(0, 50).replaceAll("-+$", "");
        }
        return s.isEmpty() ? "design" : s;
    }

    private static String checkTitle(ResourceResolver resolver, String title, String ownId) {
        String name = title == null ? "" : title.trim();
        if (name.isEmpty()) {
            throw new IllegalArgumentException("Give the dialog design a name");
        }
        if (name.length() > MAX_TITLE || name.chars().anyMatch(c -> c < 0x20)) {
            throw new IllegalArgumentException("A name has at most " + MAX_TITLE + " characters, on one line");
        }
        for (Design d : list(resolver)) {
            if (!d.id.equals(ownId) && d.title.equalsIgnoreCase(name)) {
                throw new IllegalArgumentException("There already is a dialog design named \"" + d.title + "\"");
            }
        }
        return name;
    }

    private static Resource resource(ResourceResolver resolver, String id) {
        return id == null || !ID.matcher(id).matches() ? null : resolver.getResource(ROOT + "/" + id);
    }

    private static Resource existing(ResourceResolver resolver, String id) {
        Resource r = resource(resolver, id);
        if (r == null) {
            throw new IllegalArgumentException("No dialog design \"" + id + "\"");
        }
        return r;
    }

    private static ModifiableValueMap writable(Resource r) throws PersistenceException {
        ModifiableValueMap p = r.adaptTo(ModifiableValueMap.class);
        if (p == null) {
            throw new PersistenceException("not writable: " + r.getPath());
        }
        return p;
    }

    private static void touch(ResourceResolver resolver, ModifiableValueMap p) {
        p.put("jcr:lastModified", Calendar.getInstance());
        p.put("jcr:lastModifiedBy", resolver.getUserID());
    }
}
