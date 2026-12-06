package com.touchwidgetui.core.context;

/** The values of one context for one piece of content, by key. */
@FunctionalInterface
public interface ValueLookup {

    /** No values: every reference stays as it is. */
    ValueLookup NONE = key -> null;

    /** The value of a key, or null when there is none (the reference stays as it is). */
    String value(String key);
}
