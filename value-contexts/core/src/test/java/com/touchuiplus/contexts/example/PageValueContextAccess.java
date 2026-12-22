package com.touchuiplus.contexts.example;

import com.touchuiplus.contexts.ValueContext;

/** Test access to the example context. */
public final class PageValueContextAccess {

    private PageValueContextAccess() {
    }

    public static ValueContext create() {
        return new PageValueContext();
    }
}
