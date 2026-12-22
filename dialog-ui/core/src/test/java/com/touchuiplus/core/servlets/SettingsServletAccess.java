package com.touchuiplus.core.servlets;

import java.io.IOException;
import java.util.List;

import org.apache.sling.api.resource.ResourceResolver;

import com.touchuiplus.core.settings.ComponentIndex;

/** Test access to the servlet's JSON output. */
public final class SettingsServletAccess {

    private SettingsServletAccess() {
    }

    public static String config(ResourceResolver resolver, String design) throws IOException {
        return SettingsServlet.config(resolver, design);
    }

    public static String configForPath(ResourceResolver resolver, String path) throws IOException {
        return SettingsServlet.configForPath(resolver, path);
    }

    public static String designs(ResourceResolver resolver) throws IOException {
        return SettingsServlet.designs(resolver);
    }

    public static String site(ResourceResolver resolver, String conf) throws IOException {
        return SettingsServlet.site(resolver, conf);
    }

    public static String sites(ResourceResolver resolver) throws IOException {
        return SettingsServlet.sites(resolver);
    }

    public static String components(List<ComponentIndex.Entry> components) throws IOException {
        return SettingsServlet.components(components);
    }
}
