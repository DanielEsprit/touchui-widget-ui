package com.touchwidgetui.core.dialog;

import java.io.IOException;
import java.io.InputStream;
import java.io.Writer;
import java.lang.reflect.Array;
import java.time.format.DateTimeFormatter;
import java.util.Calendar;
import java.util.Collection;
import java.util.Date;
import java.util.Map;

/**
 * Small streaming JSON writer: objects, names and the value types a JCR property can hold.
 * Dates are written as ISO 8601 (the browser accepts both that and Sling's own date format).
 * Binary values are skipped by {@link #isWritable(Object)}.
 */
public final class JsonWriter {

    private final Writer out;
    private boolean needComma;

    public JsonWriter(Writer out) {
        this.out = out;
    }

    public JsonWriter beginObject() throws IOException {
        comma();
        out.write('{');
        needComma = false;
        return this;
    }

    public JsonWriter endObject() throws IOException {
        out.write('}');
        needComma = true;
        return this;
    }

    public JsonWriter name(String name) throws IOException {
        if (needComma) {
            out.write(',');
        }
        string(name);
        out.write(':');
        needComma = false;
        return this;
    }

    public JsonWriter beginArray() throws IOException {
        comma();
        out.write('[');
        needComma = false;
        return this;
    }

    public JsonWriter endArray() throws IOException {
        out.write(']');
        needComma = true;
        return this;
    }

    public JsonWriter value(Object value) throws IOException {
        comma();
        raw(value);
        needComma = true;
        return this;
    }

    /** Separates array elements (after name() no comma is pending). */
    private void comma() throws IOException {
        if (needComma) {
            out.write(',');
            needComma = false;
        }
    }

    /** False for values a JSON document cannot carry (binary streams). */
    static boolean isWritable(Object value) {
        return !(value instanceof InputStream);
    }

    private void raw(Object value) throws IOException {
        if (value == null) {
            out.write("null");
        } else if (value instanceof Boolean) {
            out.write(value.toString());
        } else if (value instanceof Number) {
            number((Number) value);
        } else if (value instanceof Calendar) {
            string(DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(
                    ((Calendar) value).toInstant().atZone(((Calendar) value).getTimeZone().toZoneId())));
        } else if (value instanceof Date) {
            string(((Date) value).toInstant().toString());
        } else if (value instanceof Map) {
            object((Map<?, ?>) value);
        } else if (value instanceof Collection) {
            array(((Collection<?>) value).toArray());
        } else if (value.getClass().isArray()) {
            array(value);
        } else {
            string(value.toString());
        }
    }

    /** A map as an object: keys as strings, values written like value(). */
    private void object(Map<?, ?> map) throws IOException {
        out.write('{');
        boolean first = true;
        for (Map.Entry<?, ?> e : map.entrySet()) {
            if (!first) {
                out.write(',');
            }
            first = false;
            string(String.valueOf(e.getKey()));
            out.write(':');
            raw(e.getValue());
        }
        out.write('}');
    }

    private void array(Object array) throws IOException {
        out.write('[');
        int length = Array.getLength(array);
        for (int i = 0; i < length; i++) {
            if (i > 0) {
                out.write(',');
            }
            raw(Array.get(array, i));
        }
        out.write(']');
    }

    private void number(Number n) throws IOException {
        double d = n.doubleValue();
        if (Double.isNaN(d) || Double.isInfinite(d)) {
            out.write("null");
        } else {
            out.write(n.toString());
        }
    }

    private void string(String s) throws IOException {
        out.write('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':
                    out.write("\\\"");
                    break;
                case '\\':
                    out.write("\\\\");
                    break;
                case '\n':
                    out.write("\\n");
                    break;
                case '\r':
                    out.write("\\r");
                    break;
                case '\t':
                    out.write("\\t");
                    break;
                case '\b':
                    out.write("\\b");
                    break;
                case '\f':
                    out.write("\\f");
                    break;
                default:
                    // also escape < > & and the JS line separators, so the JSON is safe to embed anywhere
                    if (c < 0x20 || c == '<' || c == '>' || c == '&' || c == ' ' || c == ' ') {
                        out.write(String.format("\\u%04x", (int) c));
                    } else {
                        out.write(c);
                    }
            }
        }
        out.write('"');
    }
}
