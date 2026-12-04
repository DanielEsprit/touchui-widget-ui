package com.touchwidgetui.core.servlets;

import java.io.IOException;
import java.util.List;

import org.apache.sling.api.resource.ResourceResolver;

import com.touchwidgetui.core.settings.ComponentIndex;

/** Test access to the servlet's JSON output. */
public final class SettingsServletAccess {

    private SettingsServletAccess() {
    }

    public static String config(ResourceResolver resolver) throws IOException {
        return SettingsServlet.config(resolver);
    }

    public static String components(List<ComponentIndex.Entry> components) throws IOException {
        return SettingsServlet.components(components);
    }
}
