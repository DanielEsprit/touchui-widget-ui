package com.touchwidgetui.core.tokens;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Design tokens in the W3C Design Tokens Community Group (DTCG) format.
 *
 * <pre>
 * {
 *   "forms": {
 *     "$type": "dimension",
 *     "title": {
 *       "padding": { "$value": "12px", "$description": "Around form titles" },
 *       "color":   { "$type": "color", "$value": "{color.brand.primary}" }
 *     }
 *   }
 * }
 * </pre>
 *
 * A token is an object with "$value"; any other object is a group. "$type" is inherited from
 * the enclosing groups. A value "{color.brand.primary}" is an alias of another token. Keys
 * starting with "$" are metadata, never tokens or groups.
 *
 * In content, a token is referenced as <code>${design:token.forms.title.padding}</code>
 * (see {@link #REFERENCE}); the request filter replaces it with the token's value.
 */
public final class DesignTokens {

    /** <code>${design:token.a.b.c}</code>: group 1 is the token's path. */
    public static final Pattern REFERENCE = Pattern.compile("\\$\\{design:token\\.([^{}$\\s]+?)\\}");
    /** Marks a text that may contain a reference (a quick check before the regular expression). */
    public static final String REFERENCE_START = "${design:token.";

    private static final Pattern ALIAS = Pattern.compile("^\\{([^{}]+)\\}$");
    private static final int MAX_ALIAS_DEPTH = 32;

    private DesignTokens() {
    }

    /** One token, flattened. */
    public static final class Token {
        /** "forms.title.padding" */
        public final String path;
        /** The DTCG type, own or inherited ("" when there is none). */
        public final String type;
        /** The value as it is used in CSS or content: aliases resolved, composites formatted. */
        public final String value;
        /** The "$value" as written in the document (JSON for composite values). */
        public final String raw;
        /** The token this one is an alias of, if its value is an alias. */
        public final String alias;
        public final String description;

        Token(String path, String type, String value, String raw, String alias, String description) {
            this.path = path;
            this.type = type == null ? "" : type;
            this.value = value == null ? "" : value;
            this.raw = raw == null ? "" : raw;
            this.alias = alias;
            this.description = description == null ? "" : description;
        }

        /** The reference to use in content. */
        public String reference() {
            return "${design:token." + path + "}";
        }
    }

    /** The difference of one token between two sets. */
    public static final class Change {
        public enum Kind { ADDED, REMOVED, CHANGED }

        public final String path;
        public final Kind kind;
        public final Token before;
        public final Token after;
        /** What changed: "value", "type", "description" (empty for added and removed tokens). */
        public final List<String> fields;

        Change(String path, Kind kind, Token before, Token after, List<String> fields) {
            this.path = path;
            this.kind = kind;
            this.before = before;
            this.after = after;
            this.fields = fields;
        }
    }

    /** True when the whole text is one reference. */
    public static boolean isReference(String text) {
        return text != null && REFERENCE.matcher(text.trim()).matches();
    }

    /**
     * The tokens of a DTCG document, in document order.
     *
     * @throws IllegalArgumentException when the document is not a valid set of tokens
     *                                  (a token inside a token, a name with ".", "{" or "}",
     *                                  an alias to a missing token or an alias loop)
     */
    public static Map<String, Token> flatten(Map<String, Object> document) {
        Map<String, RawToken> raw = new LinkedHashMap<>();
        collect(document, "", null, raw);
        Map<String, Token> out = new LinkedHashMap<>();
        for (RawToken t : raw.values()) {
            String alias = aliasOf(t.value);
            String type = t.type;
            if (type == null && alias != null) {
                type = typeOf(alias, raw, new HashSet<>());
            }
            String value = format(resolveAliases(t.value, raw, new HashSet<>(Collections.singleton(t.path)), 0), type);
            out.put(t.path, new Token(t.path, type, value, rawText(t.value), alias, t.description));
        }
        return out;
    }

    /** Parse and flatten a DTCG JSON document. */
    public static Map<String, Token> parse(String json) {
        return flatten(com.touchwidgetui.core.dialog.JsonReader.parseObject(json));
    }

    /** path -&gt; value, for replacing references. */
    public static Map<String, String> values(Map<String, Token> tokens) {
        Map<String, String> out = new LinkedHashMap<>();
        for (Token t : tokens.values()) {
            out.put(t.path, t.value);
        }
        return out;
    }

    /**
     * Replace every reference to a known token; unknown references are left as they are.
     *
     * @param escape escapes a token value for where it is written (HTML, a JSON string)
     */
    public static String replace(String text, Map<String, String> values, Function<String, String> escape) {
        if (text == null || values.isEmpty() || !text.contains(REFERENCE_START)) {
            return text;
        }
        Matcher m = REFERENCE.matcher(text);
        StringBuffer sb = new StringBuffer(text.length());
        while (m.find()) {
            String value = values.get(m.group(1));
            m.appendReplacement(sb, Matcher.quoteReplacement(value == null ? m.group() : escape.apply(value)));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    /** How the tokens changed from one set to another: changed and added in the new set's order, then removed. */
    public static List<Change> diff(Map<String, Token> from, Map<String, Token> to) {
        List<Change> out = new ArrayList<>();
        for (Token after : to.values()) {
            Token before = from.get(after.path);
            if (before == null) {
                out.add(new Change(after.path, Change.Kind.ADDED, null, after, Collections.<String>emptyList()));
                continue;
            }
            List<String> fields = new ArrayList<>();
            if (!before.raw.equals(after.raw) || !before.value.equals(after.value)) {
                fields.add("value");
            }
            if (!before.type.equals(after.type)) {
                fields.add("type");
            }
            if (!before.description.equals(after.description)) {
                fields.add("description");
            }
            if (!fields.isEmpty()) {
                out.add(new Change(after.path, Change.Kind.CHANGED, before, after, fields));
            }
        }
        for (Token before : from.values()) {
            if (!to.containsKey(before.path)) {
                out.add(new Change(before.path, Change.Kind.REMOVED, before, null, Collections.<String>emptyList()));
            }
        }
        return out;
    }

    // ------------------------------------------------------------------ parsing

    private static final class RawToken {
        final String path;
        final String type;
        final Object value;
        final String description;

        RawToken(String path, String type, Object value, String description) {
            this.path = path;
            this.type = type;
            this.value = value;
            this.description = description;
        }
    }

    @SuppressWarnings("unchecked")
    private static void collect(Map<String, Object> group, String prefix, String inheritedType, Map<String, RawToken> out) {
        String type = group.get("$type") instanceof String ? (String) group.get("$type") : inheritedType;
        for (Map.Entry<String, Object> e : group.entrySet()) {
            String name = e.getKey();
            if (name.startsWith("$")) {
                continue;
            }
            checkName(name, prefix);
            if (!(e.getValue() instanceof Map)) {
                throw new IllegalArgumentException("\"" + prefix + name + "\" is neither a token (an object with \"$value\") nor a group");
            }
            Map<String, Object> child = (Map<String, Object>) e.getValue();
            String path = prefix + name;
            if (child.containsKey("$value")) {
                for (String key : child.keySet()) {
                    if (!key.startsWith("$")) {
                        throw new IllegalArgumentException("Token \"" + path + "\" has a child \"" + key + "\": a token cannot contain tokens");
                    }
                }
                String own = child.get("$type") instanceof String ? (String) child.get("$type") : type;
                Object description = child.get("$description");
                out.put(path, new RawToken(path, own, child.get("$value"), description instanceof String ? (String) description : null));
            } else {
                collect(child, path + ".", type, out);
            }
        }
    }

    private static void checkName(String name, String prefix) {
        if (name.isEmpty() || name.contains(".") || name.contains("{") || name.contains("}")) {
            throw new IllegalArgumentException("\"" + prefix + name + "\": a token or group name cannot be empty or contain '.', '{' or '}'");
        }
    }

    private static String aliasOf(Object value) {
        if (value instanceof String) {
            Matcher m = ALIAS.matcher(((String) value).trim());
            return m.matches() ? m.group(1).trim() : null;
        }
        return null;
    }

    private static String typeOf(String path, Map<String, RawToken> raw, Set<String> seen) {
        RawToken t = raw.get(path);
        if (t == null || !seen.add(path)) {
            return null;
        }
        if (t.type != null) {
            return t.type;
        }
        String alias = aliasOf(t.value);
        return alias == null ? null : typeOf(alias, raw, seen);
    }

    /** The value with every alias (also inside composite values) replaced by what it points to. */
    @SuppressWarnings("unchecked")
    private static Object resolveAliases(Object value, Map<String, RawToken> raw, Set<String> seen, int depth) {
        if (depth > MAX_ALIAS_DEPTH) {
            throw new IllegalArgumentException("Aliases nested too deeply at " + seen);
        }
        String alias = aliasOf(value);
        if (alias != null) {
            RawToken target = raw.get(alias);
            if (target == null) {
                throw new IllegalArgumentException("Alias {" + alias + "} points to a token that does not exist");
            }
            if (!seen.add(alias)) {
                throw new IllegalArgumentException("Alias loop: " + String.join(" -> ", seen) + " -> " + alias);
            }
            Object resolved = resolveAliases(target.value, raw, seen, depth + 1);
            seen.remove(alias);
            return resolved;
        }
        if (value instanceof Map) {
            Map<String, Object> out = new LinkedHashMap<>();
            for (Map.Entry<String, Object> e : ((Map<String, Object>) value).entrySet()) {
                out.put(e.getKey(), resolveAliases(e.getValue(), raw, seen, depth + 1));
            }
            return out;
        }
        if (value instanceof List) {
            List<Object> out = new ArrayList<>();
            for (Object item : (List<Object>) value) {
                out.add(resolveAliases(item, raw, seen, depth + 1));
            }
            return out;
        }
        return value;
    }

    // ------------------------------------------------------------------ formatting

    /** A token value as CSS / content text. */
    @SuppressWarnings("unchecked")
    static String format(Object value, String type) {
        if (value == null) {
            return "";
        }
        if (value instanceof Number) {
            return number((Number) value);
        }
        if (value instanceof List) {
            List<Object> list = (List<Object>) value;
            if ("cubicBezier".equals(type) && list.size() == 4) {
                return "cubic-bezier(" + join(list, ", ", null) + ")";
            }
            if ("fontFamily".equals(type)) {
                return join(list, ", ", "fontFamily");
            }
            return join(list, ", ", type);
        }
        if (value instanceof Map) {
            return composite((Map<String, Object>) value, type);
        }
        String s = String.valueOf(value);
        if ("fontFamily".equals(type) && s.contains(" ") && !s.contains(",") && !s.startsWith("\"") && !s.startsWith("'")) {
            return "\"" + s + "\"";
        }
        return s;
    }

    private static String composite(Map<String, Object> v, String type) {
        // the 2025 DTCG format: dimensions and durations as {value, unit}, colours as {colorSpace, components, hex}
        if (v.containsKey("value") && v.containsKey("unit") && v.size() <= 2) {
            return format(v.get("value"), null) + v.get("unit");
        }
        if (v.containsKey("colorSpace") || ("color".equals(type) && v.containsKey("hex"))) {
            return color(v);
        }
        if ("shadow".equals(type) || (v.containsKey("offsetX") && v.containsKey("offsetY"))) {
            return (Boolean.TRUE.equals(v.get("inset")) ? "inset " : "") + parts(v, "shadow", "offsetX", "offsetY", "blur", "spread", "color");
        }
        if ("border".equals(type)) {
            return parts(v, "border", "width", "style", "color");
        }
        if ("transition".equals(type)) {
            return parts(v, "transition", "duration", "timingFunction", "delay");
        }
        if ("typography".equals(type) || v.containsKey("fontFamily") && v.containsKey("fontSize")) {
            String size = format(v.get("fontSize"), "dimension");
            if (v.get("lineHeight") != null) {
                size += "/" + format(v.get("lineHeight"), "number");
            }
            String weight = v.get("fontWeight") == null ? "" : format(v.get("fontWeight"), "fontWeight") + " ";
            return (weight + size + " " + format(v.get("fontFamily"), "fontFamily")).trim();
        }
        if ("strokeStyle".equals(type) && v.containsKey("dashArray")) {
            return format(v.get("dashArray"), "dimension") + " " + format(v.get("lineCap"), null);
        }
        return com.touchwidgetui.core.tokens.TokenJson.compact(v);
    }

    @SuppressWarnings("unchecked")
    private static String color(Map<String, Object> v) {
        Object alpha = v.get("alpha");
        boolean opaque = alpha == null || (alpha instanceof Number && ((Number) alpha).doubleValue() >= 1);
        if (v.get("hex") instanceof String && opaque) {
            return (String) v.get("hex");
        }
        Object components = v.get("components");
        String space = v.get("colorSpace") == null ? "srgb" : String.valueOf(v.get("colorSpace"));
        if (components instanceof List && ((List<Object>) components).size() == 3) {
            List<Object> c = (List<Object>) components;
            String a = opaque ? "" : " / " + format(alpha, null);
            if ("srgb".equals(space) && c.stream().allMatch(x -> x instanceof Number)) {
                StringBuilder sb = new StringBuilder("rgb(");
                for (int i = 0; i < 3; i++) {
                    sb.append(i == 0 ? "" : " ").append(Math.round(((Number) c.get(i)).doubleValue() * 255));
                }
                return sb.append(a).append(")").toString();
            }
            if ("hsl".equals(space) || "hwb".equals(space) || "lab".equals(space) || "lch".equals(space)
                    || "oklab".equals(space) || "oklch".equals(space)) {
                return space + "(" + join(c, " ", null) + a + ")";
            }
            return "color(" + space + " " + join(c, " ", null) + a + ")";
        }
        return v.get("hex") instanceof String ? (String) v.get("hex") : TokenJson.compact(v);
    }

    private static String parts(Map<String, Object> v, String type, String... names) {
        StringBuilder sb = new StringBuilder();
        for (String name : names) {
            Object part = v.get(name);
            if (part == null) {
                continue;
            }
            String text = format(part, "color".equals(name) ? "color" : "timingFunction".equals(name) ? "cubicBezier" : null);
            if (!text.isEmpty()) {
                sb.append(sb.length() == 0 ? "" : " ").append(text);
            }
        }
        return sb.toString();
    }

    private static String join(List<Object> list, String separator, String type) {
        StringBuilder sb = new StringBuilder();
        for (Object item : list) {
            if (sb.length() > 0) {
                sb.append(separator);
            }
            sb.append(format(item, type));
        }
        return sb.toString();
    }

    private static String number(Number n) {
        double d = n.doubleValue();
        if (d == Math.rint(d) && !Double.isInfinite(d) && Math.abs(d) < 1e15) {
            return String.valueOf((long) d);
        }
        return String.valueOf(d);
    }

    private static String rawText(Object value) {
        if (value instanceof String) {
            return (String) value;
        }
        if (value instanceof Number) {
            return number((Number) value);
        }
        return value == null ? "" : TokenJson.compact(value);
    }

    /** True when both token sets have the same values (used by tests and the compare view). */
    public static boolean sameValues(Map<String, Token> a, Map<String, Token> b) {
        if (!a.keySet().equals(b.keySet())) {
            return false;
        }
        for (Token t : a.values()) {
            if (!Objects.equals(t.value, b.get(t.path).value)) {
                return false;
            }
        }
        return true;
    }
}
