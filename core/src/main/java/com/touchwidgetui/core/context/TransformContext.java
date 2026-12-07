package com.touchwidgetui.core.context;

import java.util.Locale;

/** What a transform may need to know about the content: its locale and path. */
public final class TransformContext {

    private final Locale locale;
    private final String path;

    public TransformContext(Locale locale, String path) {
        this.locale = locale == null ? Locale.ENGLISH : locale;
        this.path = path;
    }

    /** The content's language (its page's), or English. */
    public Locale locale() {
        return locale;
    }

    /** The content's path, or null. */
    public String path() {
        return path;
    }
}
