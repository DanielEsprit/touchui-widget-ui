package com.touchwidgetui.core.context;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** What a context offers in the menu for one piece of content. */
public final class ContextListing {

    private final List<ContextItem> items;
    private String source = "";
    private String emptyText = "";

    private ContextListing(List<ContextItem> items) {
        this.items = items == null ? Collections.<ContextItem>emptyList() : Collections.unmodifiableList(new ArrayList<>(items));
    }

    /** The items, in the order the menu lists them. */
    public static ContextListing of(List<ContextItem> items) {
        return new ContextListing(items);
    }

    /** Nothing to offer; the text says why (e.g. "This site has no design token library."). */
    public static ContextListing empty(String why) {
        return new ContextListing(null).emptyText(why);
    }

    /** Where the values come from, shown above the list (e.g. "Brand v2 · latest"). */
    public ContextListing source(String source) {
        this.source = source == null ? "" : source;
        return this;
    }

    /** Shown when there are no items. */
    public ContextListing emptyText(String text) {
        this.emptyText = text == null ? "" : text;
        return this;
    }

    public List<ContextItem> items() {
        return items;
    }

    public String source() {
        return source;
    }

    public String emptyText() {
        return emptyText;
    }
}
