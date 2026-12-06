package com.touchwidgetui.core.tokens;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;
import org.apache.sling.api.resource.ValueMap;

import com.touchwidgetui.core.dialog.JsonReader;

/**
 * Design token libraries, stored with the caller's resource resolver:
 *
 * <pre>
 * /conf/touch-widget-ui/design-tokens          sling:Folder
 *     brand                                    a library: jcr:title, jcr:description
 *         v1                                   a version: version (1), jcr:title, jcr:description,
 *         v2                                     source (new / copy / import), basedOn (v1),
 *                                                tokens (the DTCG JSON), tokenCount, created(By),
 *                                                jcr:lastModified(By)
 * </pre>
 *
 * Every version stays editable. Sites choose a library and a version (or "latest") in the
 * Configuration Browser (see {@link SiteConfig}).
 */
public final class TokenStore {

    public static final String ROOT = "/conf/touch-widget-ui/design-tokens";
    /** "latest" (or empty) in a site's configuration: the library's highest version. */
    public static final String LATEST = "latest";

    private static final Pattern ID = Pattern.compile("[a-z0-9][a-z0-9_-]{0,63}");
    private static final Pattern VERSION_NAME = Pattern.compile("v([1-9][0-9]{0,6})");
    private static final String NT_UNSTRUCTURED = "nt:unstructured";

    private TokenStore() {
    }

    /** A library and its versions (oldest first). */
    public static final class Library {
        public final String id;
        public final String title;
        public final String description;
        public final List<Version> versions;

        Library(String id, String title, String description, List<Version> versions) {
            this.id = id;
            this.title = title;
            this.description = description;
            this.versions = versions;
        }

        /** The highest version, or null for a library without any. */
        public Version latest() {
            return versions.isEmpty() ? null : versions.get(versions.size() - 1);
        }
    }

    /** One version of a library (without its tokens, unless read with {@link #version}). */
    public static final class Version {
        public final String library;
        public final String name;
        public final long number;
        public final String title;
        public final String description;
        public final String source;
        public final String basedOn;
        public final long tokenCount;
        public final Calendar created;
        public final String createdBy;
        public final Calendar modified;
        public final String modifiedBy;
        /** The DTCG JSON; only set when read with {@link TokenStore#version}. */
        public final String tokens;

        Version(String library, Resource r, boolean withTokens) {
            ValueMap p = r.getValueMap();
            this.library = library;
            this.name = r.getName();
            this.number = p.get("version", numberOf(r.getName()));
            this.title = p.get("jcr:title", "");
            this.description = p.get("jcr:description", "");
            this.source = p.get("source", "");
            this.basedOn = p.get("basedOn", "");
            this.tokenCount = p.get("tokenCount", 0L);
            Calendar made = p.get("created", Calendar.class);
            this.created = made != null ? made : p.get("jcr:created", Calendar.class);
            this.createdBy = p.get("createdBy", p.get("jcr:createdBy", ""));
            this.modified = p.get("jcr:lastModified", Calendar.class);
            this.modifiedBy = p.get("jcr:lastModifiedBy", "");
            this.tokens = withTokens ? p.get("tokens", "{}") : null;
        }
    }

    // ------------------------------------------------------------------ reading

    /** Every library the user can read, by title. */
    public static List<Library> libraries(ResourceResolver resolver) {
        Resource root = resolver.getResource(ROOT);
        List<Library> out = new ArrayList<>();
        if (root == null) {
            return out;
        }
        for (Resource lib : root.getChildren()) {
            if (ID.matcher(lib.getName()).matches()) {
                out.add(library(lib));
            }
        }
        out.sort(Comparator.comparing((Library l) -> l.title.toLowerCase()).thenComparing(l -> l.id));
        return out;
    }

    /** One library, or null. */
    public static Library library(ResourceResolver resolver, String id) {
        Resource lib = id == null || !ID.matcher(id).matches() ? null : resolver.getResource(ROOT + "/" + id);
        return lib == null ? null : library(lib);
    }

    private static Library library(Resource lib) {
        List<Version> versions = new ArrayList<>();
        for (Resource v : lib.getChildren()) {
            if (VERSION_NAME.matcher(v.getName()).matches()) {
                versions.add(new Version(lib.getName(), v, false));
            }
        }
        versions.sort(Comparator.comparingLong(v -> v.number));
        ValueMap p = lib.getValueMap();
        return new Library(lib.getName(), p.get("jcr:title", lib.getName()), p.get("jcr:description", ""), versions);
    }

    /**
     * A version with its tokens. "latest" or empty: the highest version.
     *
     * @return null when the library or the version does not exist
     */
    public static Version version(ResourceResolver resolver, String library, String version) {
        String name = versionName(resolver, library, version);
        Resource r = name == null ? null : resolver.getResource(ROOT + "/" + library + "/" + name);
        return r == null ? null : new Version(library, r, true);
    }

    /** The node name of a version ("latest" resolved), or null. */
    public static String versionName(ResourceResolver resolver, String library, String version) {
        if (version == null || version.isEmpty() || LATEST.equals(version)) {
            Library lib = library(resolver, library);
            Version latest = lib == null ? null : lib.latest();
            return latest == null ? null : latest.name;
        }
        String name = version.startsWith("v") ? version : "v" + version;
        return VERSION_NAME.matcher(name).matches() && library != null && ID.matcher(library).matches() ? name : null;
    }

    // ------------------------------------------------------------------ writing

    /**
     * Create a library with its first version: the imported tokens, or none.
     *
     * @throws IllegalArgumentException a bad id, an id in use, or invalid tokens
     */
    public static Library createLibrary(ResourceResolver resolver, String id, String title, String description, String tokens)
            throws PersistenceException {
        if (id == null || !ID.matcher(id).matches()) {
            throw new IllegalArgumentException("A library id is 1 to 64 lower-case letters, digits, '-' or '_', starting with a letter or digit");
        }
        Resource root = ResourceUtil.getOrCreateResource(resolver, ROOT,
                Collections.singletonMap("jcr:primaryType", (Object) "sling:Folder"), "sling:Folder", false);
        if (root.getChild(id) != null) {
            throw new IllegalArgumentException("A library \"" + id + "\" already exists");
        }
        String json = normalize(tokens == null || tokens.trim().isEmpty() ? "{}" : tokens);
        Map<String, Object> props = new HashMap<>();
        props.put("jcr:primaryType", NT_UNSTRUCTURED);
        props.put("jcr:title", title == null || title.trim().isEmpty() ? id : title.trim());
        if (description != null && !description.trim().isEmpty()) {
            props.put("jcr:description", description.trim());
        }
        Resource lib = resolver.create(root, id, props);
        writeVersion(resolver, lib, 1, json, tokens == null || tokens.trim().isEmpty() ? "new" : "import", null,
                "Version 1", null);
        resolver.commit();
        return library(lib);
    }

    /** Change a library's title and description. */
    public static void updateLibrary(ResourceResolver resolver, String id, String title, String description) throws PersistenceException {
        Resource lib = existing(resolver, id);
        ModifiableValueMap p = writable(lib);
        if (title != null) {
            p.put("jcr:title", title.trim().isEmpty() ? id : title.trim());
        }
        if (description != null) {
            if (description.trim().isEmpty()) {
                p.remove("jcr:description");
            } else {
                p.put("jcr:description", description.trim());
            }
        }
        resolver.commit();
    }

    /**
     * Add the next version: a copy of an existing version (from), or imported tokens.
     *
     * @return the new version (without its tokens)
     */
    public static Version createVersion(ResourceResolver resolver, String library, String from, String tokens,
                                        String title, String description) throws PersistenceException {
        Resource lib = existing(resolver, library);
        Library current = library(lib);
        String json;
        String source;
        String basedOn = null;
        if (tokens != null) {
            json = normalize(tokens);
            source = "import";
            basedOn = current.latest() == null ? null : current.latest().name;
        } else {
            Version base = version(resolver, library, from);
            if (base == null) {
                throw new IllegalArgumentException("No version \"" + from + "\" in " + library);
            }
            json = base.tokens;
            source = "copy";
            basedOn = base.name;
        }
        if (from != null && tokens != null) {
            String name = versionName(resolver, library, from);
            basedOn = name != null ? name : basedOn;
        }
        long next = current.latest() == null ? 1 : current.latest().number + 1;
        Resource v = writeVersion(resolver, lib, next, json, source, basedOn,
                title == null || title.trim().isEmpty() ? "Version " + next : title.trim(), description);
        resolver.commit();
        return new Version(library, v, false);
    }

    /** Replace a version's tokens (and, when given, its title and description). */
    public static Version saveVersion(ResourceResolver resolver, String library, String version, String tokens,
                                      String title, String description) throws PersistenceException {
        Resource v = existingVersion(resolver, library, version);
        ModifiableValueMap p = writable(v);
        if (tokens != null) {
            String json = normalize(tokens);
            p.put("tokens", json);
            p.put("tokenCount", (long) DesignTokens.parse(json).size());
        }
        if (title != null) {
            p.put("jcr:title", title.trim().isEmpty() ? "Version " + p.get("version", numberOf(v.getName())) : title.trim());
        }
        if (description != null) {
            if (description.trim().isEmpty()) {
                p.remove("jcr:description");
            } else {
                p.put("jcr:description", description.trim());
            }
        }
        touch(resolver, p);
        resolver.commit();
        return new Version(library, v, false);
    }

    public static void deleteVersion(ResourceResolver resolver, String library, String version) throws PersistenceException {
        Resource v = existingVersion(resolver, library, version);
        if (library(v.getParent()).versions.size() <= 1) {
            throw new IllegalArgumentException("A library keeps at least one version: delete the library instead");
        }
        resolver.delete(v);
        resolver.commit();
    }

    public static void deleteLibrary(ResourceResolver resolver, String library) throws PersistenceException {
        resolver.delete(existing(resolver, library));
        resolver.commit();
    }

    /**
     * Check a DTCG document and return it indented, as it is stored.
     *
     * @throws IllegalArgumentException invalid JSON or invalid tokens
     */
    public static String normalize(String tokens) {
        Map<String, Object> doc = JsonReader.parseObject(tokens);
        DesignTokens.flatten(doc);
        return TokenJson.pretty(doc);
    }

    private static Resource writeVersion(ResourceResolver resolver, Resource lib, long number, String json, String source,
                                         String basedOn, String title, String description) throws PersistenceException {
        Map<String, Object> props = new HashMap<>();
        props.put("jcr:primaryType", NT_UNSTRUCTURED);
        props.put("version", number);
        props.put("jcr:title", title);
        if (description != null && !description.trim().isEmpty()) {
            props.put("jcr:description", description.trim());
        }
        props.put("source", source);
        if (basedOn != null) {
            props.put("basedOn", basedOn);
        }
        props.put("tokens", json);
        props.put("tokenCount", (long) DesignTokens.parse(json).size());
        Calendar now = Calendar.getInstance();
        // not jcr:created(By): the repository manages those
        props.put("created", now);
        props.put("createdBy", resolver.getUserID());
        props.put("jcr:lastModified", now);
        props.put("jcr:lastModifiedBy", resolver.getUserID());
        return resolver.create(lib, "v" + number, props);
    }

    private static void touch(ResourceResolver resolver, ModifiableValueMap p) {
        p.put("jcr:lastModified", Calendar.getInstance());
        p.put("jcr:lastModifiedBy", resolver.getUserID());
    }

    private static Resource existing(ResourceResolver resolver, String library) {
        Resource lib = library == null || !ID.matcher(library).matches() ? null : resolver.getResource(ROOT + "/" + library);
        if (lib == null) {
            throw new IllegalArgumentException("No design token library \"" + library + "\"");
        }
        return lib;
    }

    private static Resource existingVersion(ResourceResolver resolver, String library, String version) {
        existing(resolver, library);
        String name = versionName(resolver, library, version);
        Resource v = name == null ? null : resolver.getResource(ROOT + "/" + library + "/" + name);
        if (v == null) {
            throw new IllegalArgumentException("No version \"" + version + "\" in " + library);
        }
        return v;
    }

    private static ModifiableValueMap writable(Resource r) throws PersistenceException {
        ModifiableValueMap p = r.adaptTo(ModifiableValueMap.class);
        if (p == null) {
            throw new PersistenceException("not writable: " + r.getPath());
        }
        return p;
    }

    private static long numberOf(String name) {
        java.util.regex.Matcher m = VERSION_NAME.matcher(name);
        return m.matches() ? Long.parseLong(m.group(1)) : 0L;
    }
}
