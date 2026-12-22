package com.touchuiplus.core.settings;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.apache.sling.api.resource.ValueMap;

/**
 * The central touch-widget-ui settings, stored as properties of one node
 * ({@link #PATH}) and edited in Tools &gt; Touch X Widget - UI.
 *
 * Only the properties listed here are read or written. Each has a kind that decides how a
 * submitted value is checked: theme colours and sizes end up in a stylesheet, so they are
 * held to a strict format. A colour or a size may also be a value context reference
 * (${design:token.color.brand}, or any other context's): it is stored as it is, and the page
 * editor replaces it with its value when the twu-value-contexts product is installed (without it,
 * the default applies). Defaults live in the browser (frontend/src/core/settings.ts):
 * a property that is not stored means "use the default".
 */
public final class Settings {

    /** Where the settings are stored. */
    public static final String PATH = "/conf/touch-widget-ui/settings";

    enum Kind { BOOLEAN, COLOR, SIZE, TYPES, GROUPS }

    /** Every setting, in the order they are written out. */
    static final Map<String, Kind> KEYS = new LinkedHashMap<>();

    private static final List<String> SECTION_COLORS = Arrays.asList("accent", "text", "textMuted", "textSubtle", "surface",
            "card", "cardBorder", "divider", "inputBorder");

    private static String capitalize(String key) {
        return Character.toUpperCase(key.charAt(0)) + key.substring(1);
    }

    static {
        for (String key : Arrays.asList("enabled", "navTabs", "search", "resizable")) {
            KEYS.put(key, Kind.BOOLEAN);
        }
        for (String key : SECTION_COLORS) {
            KEYS.put(key, Kind.COLOR);
        }
        for (String key : Arrays.asList("radiusDialog", "radiusCard", "radiusControl", "cardPadding", "gap",
                "navWidth", "subnavWidth", "fieldMin", "dialogWidth", "dialogHeight")) {
            KEYS.put(key, Kind.SIZE);
        }
        // per-section colours and spacing (headerAccent, sidebarPaddingY, ...): empty follows the whole dialog
        Map<String, List<String>> sectionSizes = new LinkedHashMap<>();
        sectionSizes.put("header", Arrays.asList("paddingY", "paddingX", "gap", "radius"));
        sectionSizes.put("sidebar", Arrays.asList("paddingY", "paddingX", "gap", "radius"));
        sectionSizes.put("cards", Arrays.asList("paddingY", "paddingX", "gap", "radius", "radiusControl"));
        sectionSizes.put("multifield", Arrays.asList("paddingY", "paddingX", "gap", "radius", "radiusControl"));
        for (Map.Entry<String, List<String>> section : sectionSizes.entrySet()) {
            for (String color : SECTION_COLORS) {
                KEYS.put(section.getKey() + capitalize(color), Kind.COLOR);
            }
            for (String size : section.getValue()) {
                KEYS.put(section.getKey() + capitalize(size), Kind.SIZE);
            }
        }
        KEYS.put("includeTypes", Kind.TYPES);
        KEYS.put("excludeTypes", Kind.TYPES);
        KEYS.put("includeGroups", Kind.GROUPS);
        KEYS.put("excludeGroups", Kind.GROUPS);
    }

    private static final Pattern REFERENCE = Pattern.compile("\\$\\{[a-z][a-z0-9_-]{0,63}:[^{}$]+\\}");
    private static final Pattern HEX = Pattern.compile("#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})");
    private static final Pattern FUNCTION_COLOR = Pattern.compile("(?:rgb|rgba|hsl|hsla)\\([0-9.,%\\s]+\\)");
    /** A resource type, a prefix ending in "/", or "*". */
    private static final Pattern TYPE_RULE = Pattern.compile("\\*|[A-Za-z0-9_\\-.:]+(?:/[A-Za-z0-9_\\-.:]+)*/?");
    static final long MAX_SIZE = 4000;

    private Settings() {
    }

    /** The stored settings, typed, without defaults. */
    public static Map<String, Object> read(ValueMap props) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (props == null) {
            return out;
        }
        for (Map.Entry<String, Kind> e : KEYS.entrySet()) {
            String key = e.getKey();
            if (!props.containsKey(key)) {
                continue;
            }
            switch (e.getValue()) {
                case BOOLEAN:
                    out.put(key, props.get(key, Boolean.FALSE));
                    break;
                case SIZE:
                    String ref = props.get(key, String.class);
                    if (isReference(ref)) {
                        out.put(key, ref.trim());
                        break;
                    }
                    Long size = props.get(key, Long.class);
                    if (size != null) {
                        out.put(key, size);
                    }
                    break;
                case TYPES:
                case GROUPS:
                    out.put(key, Arrays.asList(props.get(key, new String[0])));
                    break;
                default:
                    String value = props.get(key, String.class);
                    if (value != null && (isColor(value) || isReference(value))) {
                        out.put(key, value);
                    }
            }
        }
        return out;
    }

    /**
     * Check one submitted value. Returns the value to store (Boolean, Long, String or String[]),
     * or null to remove the property (an empty value means "back to the default").
     *
     * @throws IllegalArgumentException when the value is not valid for the setting
     */
    static Object parse(String key, Kind kind, String[] values) {
        String first = values.length > 0 && values[0] != null ? values[0].trim() : "";
        switch (kind) {
            case BOOLEAN:
                return first.isEmpty() ? null : Boolean.valueOf(first);
            case COLOR:
                if (first.isEmpty()) {
                    return null;
                }
                if (!isColor(first) && !isReference(first)) {
                    throw new IllegalArgumentException(key + ": not a colour or a value reference: " + first);
                }
                return first;
            case SIZE:
                if (first.isEmpty()) {
                    return null;
                }
                if (isReference(first)) {
                    return first;
                }
                try {
                    long size = Math.round(Double.parseDouble(first.replaceAll("px$", "")));
                    if (size < 0 || size > MAX_SIZE) {
                        throw new IllegalArgumentException(key + ": must be between 0 and " + MAX_SIZE);
                    }
                    return size;
                } catch (NumberFormatException ex) {
                    throw new IllegalArgumentException(key + ": not a number: " + first);
                }
            default:
                Set<String> list = new LinkedHashSet<>();
                for (String v : values) {
                    String item = v == null ? "" : v.trim();
                    if (item.isEmpty()) {
                        continue;
                    }
                    if (kind == Kind.TYPES) {
                        item = item.replaceAll("^/(?:apps|libs)/", "");
                        if (!TYPE_RULE.matcher(item).matches()) {
                            throw new IllegalArgumentException(key + ": not a resource type rule: " + item);
                        }
                    } else if (item.length() > 200 || item.chars().anyMatch(c -> c < 0x20)) {
                        throw new IllegalArgumentException(key + ": not a component group: " + item);
                    }
                    list.add(item);
                }
                return list.isEmpty() ? null : list.toArray(new String[0]);
        }
    }

    /** One value context reference and nothing else (its value is checked where it is used, in the browser). */
    static boolean isReference(String value) {
        return value != null && REFERENCE.matcher(value.trim()).matches();
    }

    static boolean isColor(String value) {
        return HEX.matcher(value).matches() || FUNCTION_COLOR.matcher(value).matches();
    }

    /**
     * The editor rules the bundle applies (TouchWidgetUI.editorConfig): the resource types
     * whose dialogs are rendered client-side, and the ones that never are. Groups are
     * replaced by the resource types of the components in them.
     *
     * @param groupMembers component group -&gt; resource types (only needed when groups are used)
     */
    public static Map<String, List<String>> editorRules(Map<String, Object> settings, Map<String, List<String>> groupMembers) {
        List<String> includeTypes = list(settings.get("includeTypes"));
        List<String> includeGroups = list(settings.get("includeGroups"));
        Set<String> enabled = new LinkedHashSet<>(includeTypes);
        Set<String> disabled = new LinkedHashSet<>(list(settings.get("excludeTypes")));
        for (String group : includeGroups) {
            enabled.addAll(groupMembers.getOrDefault(group, Collections.emptyList()));
        }
        for (String group : list(settings.get("excludeGroups"))) {
            disabled.addAll(groupMembers.getOrDefault(group, Collections.emptyList()));
        }
        if (includeTypes.isEmpty() && includeGroups.isEmpty()) {
            enabled.add("*"); // no include rule: every component
        }
        Map<String, List<String>> rules = new LinkedHashMap<>();
        rules.put("enabledResourceTypes", new ArrayList<>(enabled));
        rules.put("disabledResourceTypes", new ArrayList<>(disabled));
        return rules;
    }

    /** True when the rules refer to component groups (so the component index is needed). */
    public static boolean usesGroups(Map<String, Object> settings) {
        return !list(settings.get("includeGroups")).isEmpty() || !list(settings.get("excludeGroups")).isEmpty();
    }

    @SuppressWarnings("unchecked")
    private static List<String> list(Object value) {
        return value instanceof List ? (List<String>) value : Collections.emptyList();
    }
}
