package com.touchwidgetui.core.context;

/**
 * One value a context offers in the menu. Only the key and the value are needed:
 *
 * <pre>
 * ContextItem.of("title", page.getTitle()).label("Page title").group("Page")
 * </pre>
 */
public final class ContextItem {

    private final String key;
    private final String value;
    private String label;
    private String type = "";
    private String description = "";
    private String group = "";

    private ContextItem(String key, String value) {
        if (key == null || !ContextReferences.KEY.matcher(key).matches()) {
            throw new IllegalArgumentException("Not a context key: " + key);
        }
        this.key = key;
        this.value = value == null ? "" : value;
        this.label = key;
    }

    /** An item: its key (what the reference holds) and its value (what pages show). */
    public static ContextItem of(String key, String value) {
        return new ContextItem(key, value);
    }

    /** What the menu shows for it (default: the key). */
    public ContextItem label(String label) {
        this.label = label == null || label.isEmpty() ? key : label;
        return this;
    }

    /**
     * What kind of value it is: free text. "color" shows a swatch; the design tokens use the
     * DTCG types (dimension, fontFamily, ...).
     */
    public ContextItem type(String type) {
        this.type = type == null ? "" : type;
        return this;
    }

    /** Shown when the item is hovered. */
    public ContextItem description(String description) {
        this.description = description == null ? "" : description;
        return this;
    }

    /** A heading the menu lists the item under (consecutive items with the same group). */
    public ContextItem group(String group) {
        this.group = group == null ? "" : group;
        return this;
    }

    public String key() {
        return key;
    }

    public String value() {
        return value;
    }

    public String label() {
        return label;
    }

    public String type() {
        return type;
    }

    public String description() {
        return description;
    }

    public String group() {
        return group;
    }
}
