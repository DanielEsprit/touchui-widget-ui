package com.touchwidgetui.core.context;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.FormatStyle;
import java.time.temporal.TemporalAccessor;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.BiFunction;

/**
 * The transforms every installation has.
 *
 * <pre>
 * |date[:pattern]      a date or date-time value formatted: short, medium (default), long, full,
 *                      iso (2026-12-06), or a pattern (d MMM yyyy, dd/MM/yyyy HH:mm), in the
 *                      content's language
 * |upper |lower        letter case, in the content's language
 * |capitalize          the first letter upper case
 * |trim                spaces around it removed
 * |default:text        text when the value is empty
 * |truncate:n          at most n characters, ending in … when cut
 * |prefix:text         text before the value, when it is not empty
 * |suffix:text         text after the value, when it is not empty
 * </pre>
 */
public final class BuiltInTransforms {

    private static final Map<String, ValueTransform> ALL = new LinkedHashMap<>();

    static {
        ALL.put("date", new Simple("date", "Date format", "pattern",
                "Formats a date: short, medium, long, full, iso or a pattern such as d MMM yyyy") {
            @Override
            public String apply(String value, String argument, TransformContext context) {
                return date(value, argument, context);
            }
        });
        add("upper", "Upper case", "", "ALL CAPITALS", (v, c) -> v.toUpperCase(c.locale()));
        add("lower", "Lower case", "", "all small letters", (v, c) -> v.toLowerCase(c.locale()));
        add("capitalize", "Capitalize", "", "The first letter upper case",
                (v, c) -> v.isEmpty() ? v : v.substring(0, 1).toUpperCase(c.locale()) + v.substring(1));
        add("trim", "Trim", "", "Removes spaces around the value", (v, c) -> v.trim());
        ALL.put("default", new Simple("default", "Default", "text", "Used when the value is empty") {
            @Override
            public String apply(String value, String argument, TransformContext context) {
                return value.trim().isEmpty() ? (argument == null ? "" : argument) : value;
            }
        });
        ALL.put("truncate", new Simple("truncate", "Truncate", "length", "At most this many characters, ending in … when cut") {
            @Override
            public String apply(String value, String argument, TransformContext context) {
                int n;
                try {
                    n = Integer.parseInt(argument == null ? "" : argument.trim());
                } catch (NumberFormatException ex) {
                    return null;
                }
                if (n < 1) {
                    return null;
                }
                return value.length() <= n ? value : value.substring(0, n).trim() + "…";
            }
        });
        ALL.put("prefix", new Simple("prefix", "Prefix", "text", "Text before the value, when it is not empty") {
            @Override
            public String apply(String value, String argument, TransformContext context) {
                return value.isEmpty() || argument == null ? value : argument + value;
            }
        });
        ALL.put("suffix", new Simple("suffix", "Suffix", "text", "Text after the value, when it is not empty") {
            @Override
            public String apply(String value, String argument, TransformContext context) {
                return value.isEmpty() || argument == null ? value : value + argument;
            }
        });
    }

    private BuiltInTransforms() {
    }

    static ValueTransform get(String name) {
        return ALL.get(name);
    }

    static List<ValueTransform> all() {
        return Collections.unmodifiableList(new ArrayList<>(ALL.values()));
    }

    private abstract static class Simple implements ValueTransform {
        private final String name;
        private final String title;
        private final String argument;
        private final String description;

        Simple(String name, String title, String argument, String description) {
            this.name = name;
            this.title = title;
            this.argument = argument;
            this.description = description;
        }

        @Override
        public String name() {
            return name;
        }

        @Override
        public String title() {
            return title;
        }

        @Override
        public String argument() {
            return argument;
        }

        @Override
        public String description() {
            return description;
        }
    }

    private static void add(String name, String title, String argument, String description,
            BiFunction<String, TransformContext, String> fn) {
        ALL.put(name, new Simple(name, title, argument, description) {
            @Override
            public String apply(String value, String arg, TransformContext context) {
                return fn.apply(value, context);
            }
        });
    }

    /** The date transform: an empty value stays empty; one that is not a date cannot apply (null). */
    static String date(String value, String argument, TransformContext context) {
        String v = value.trim();
        if (v.isEmpty()) {
            return "";
        }
        TemporalAccessor when = parseDate(v);
        if (when == null) {
            return null;
        }
        String style = argument == null || argument.trim().isEmpty() ? "medium" : argument.trim();
        boolean dateOnly = when instanceof LocalDate;
        DateTimeFormatter f;
        switch (style) {
            case "short":
                f = DateTimeFormatter.ofLocalizedDate(FormatStyle.SHORT);
                break;
            case "medium":
                f = DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM);
                break;
            case "long":
                f = DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG);
                break;
            case "full":
                f = DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL);
                break;
            case "iso":
                f = DateTimeFormatter.ISO_LOCAL_DATE;
                break;
            case "iso-datetime":
                f = dateOnly ? DateTimeFormatter.ISO_LOCAL_DATE : DateTimeFormatter.ISO_OFFSET_DATE_TIME;
                break;
            default:
                try {
                    f = DateTimeFormatter.ofPattern(argument);
                } catch (IllegalArgumentException ex) {
                    return null;
                }
        }
        Locale locale = context == null ? Locale.ENGLISH : context.locale();
        return f.withLocale(locale).format(when);
    }

    /** ISO-8601 date-times (with an offset or zone, or without), dates, or epoch milliseconds. */
    static TemporalAccessor parseDate(String v) {
        try {
            return OffsetDateTime.parse(v).toZonedDateTime();
        } catch (DateTimeParseException ignored) {
            // next
        }
        try {
            return ZonedDateTime.parse(v);
        } catch (DateTimeParseException ignored) {
            // next
        }
        try {
            return LocalDateTime.parse(v).atZone(ZoneId.systemDefault());
        } catch (DateTimeParseException ignored) {
            // next
        }
        try {
            return LocalDate.parse(v);
        } catch (DateTimeParseException ignored) {
            // next
        }
        if (v.matches("-?\\d{9,}")) {
            return Instant.ofEpochMilli(Long.parseLong(v)).atZone(ZoneId.systemDefault());
        }
        return null;
    }
}
