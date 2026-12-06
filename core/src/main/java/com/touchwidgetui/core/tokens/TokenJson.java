package com.touchwidgetui.core.tokens;

import java.io.IOException;
import java.io.StringWriter;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;

import com.touchwidgetui.core.dialog.JsonWriter;

/** JSON text of parsed values (maps, lists, strings, numbers, booleans). */
final class TokenJson {

    private TokenJson() {
    }

    /** One line, no spaces. */
    static String compact(Object value) {
        StringWriter out = new StringWriter();
        try {
            new JsonWriter(out).value(value);
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
        return out.toString();
    }

    /** Indented by two spaces, for storing and exporting token files people read. */
    static String pretty(Object value) {
        StringBuilder sb = new StringBuilder();
        pretty(value, sb, "");
        return sb.append('\n').toString();
    }

    @SuppressWarnings("unchecked")
    private static void pretty(Object value, StringBuilder sb, String indent) {
        if (value instanceof Map) {
            Map<String, Object> map = (Map<String, Object>) value;
            if (map.isEmpty()) {
                sb.append("{}");
                return;
            }
            sb.append("{\n");
            String inner = indent + "  ";
            int i = 0;
            for (Map.Entry<String, Object> e : map.entrySet()) {
                sb.append(inner).append(compact(e.getKey())).append(": ");
                pretty(e.getValue(), sb, inner);
                sb.append(++i < map.size() ? ",\n" : "\n");
            }
            sb.append(indent).append('}');
        } else if (value instanceof List && !((List<Object>) value).isEmpty()
                && ((List<Object>) value).stream().anyMatch(v -> v instanceof Map || v instanceof List)) {
            List<Object> list = (List<Object>) value;
            sb.append("[\n");
            String inner = indent + "  ";
            for (int i = 0; i < list.size(); i++) {
                sb.append(inner);
                pretty(list.get(i), sb, inner);
                sb.append(i + 1 < list.size() ? ",\n" : "\n");
            }
            sb.append(indent).append(']');
        } else {
            sb.append(compact(value));
        }
    }
}
