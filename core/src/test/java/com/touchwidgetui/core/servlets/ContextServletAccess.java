package com.touchwidgetui.core.servlets;

import java.io.IOException;

import org.apache.sling.api.resource.ResourceResolver;

import com.touchwidgetui.core.context.ValueContext;
import com.touchwidgetui.core.context.ValueContexts;

/** Test access to the context servlet's JSON. */
public final class ContextServletAccess {

    private ContextServletAccess() {
    }

    public static String list(ValueContexts contexts, ResourceResolver resolver, String path) throws IOException {
        return ContextServlet.list(contexts, resolver, path);
    }

    public static String listing(ValueContext context, ResourceResolver resolver, String path) throws IOException {
        return ContextServlet.listing(context, resolver, path);
    }

    public static String values(ValueContexts contexts, ResourceResolver resolver, String path, String[] refs) throws IOException {
        return ContextServlet.values(contexts, resolver, path, refs);
    }
}
