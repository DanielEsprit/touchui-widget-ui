package com.touchwidgetui.core.context.example;

import com.touchwidgetui.core.context.ValueContext;

/** Test access to the example context. */
public final class PageValueContextAccess {

    private PageValueContextAccess() {
    }

    public static ValueContext create() {
        return new PageValueContext();
    }
}
