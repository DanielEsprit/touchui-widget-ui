package com.touchwidgetui.core.tokens;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import com.touchwidgetui.core.context.ContextItem;
import com.touchwidgetui.core.context.ContextListing;
import com.touchwidgetui.core.context.ValueContext;
import com.touchwidgetui.core.context.ValueLookup;

/**
 * The design tokens as a value context: <code>${design:token.forms.title.padding}</code>.
 *
 * Namespace "design", keys "token." + the token's path. The values are the tokens of the
 * content's site: the library and version its configuration chooses in the Configuration
 * Browser ({@link SiteConfig}), cached by {@link DesignTokenResolver}.
 */
@Component(service = ValueContext.class)
public class DesignTokenContext implements ValueContext {

    public static final String NAMESPACE = "design";
    /** Keys are "token." + the token's path (room for other kinds of design values later). */
    public static final String KEY_PREFIX = "token.";

    @Reference
    private DesignTokenResolver cache;

    public DesignTokenContext() {
    }

    /** Without OSGi (tests). */
    public DesignTokenContext(DesignTokenResolver cache) {
        this.cache = cache;
    }

    @Override
    public String namespace() {
        return NAMESPACE;
    }

    @Override
    public String title() {
        return "Design tokens";
    }

    @Override
    public String icon() {
        return "colorPalette";
    }

    @Override
    public String description() {
        return "The design tokens of the site's library (Configuration Browser > Properties)";
    }

    /** The site settings for a content path or a configuration (null: no configuration). */
    static SiteConfig.Values site(ResourceResolver resolver, String path) {
        if (path == null) {
            return null;
        }
        return path.startsWith("/conf/") ? SiteConfig.read(resolver, path) : SiteConfig.forPath(resolver, path);
    }

    @Override
    public boolean isActive(ResourceResolver resolver, String path) {
        SiteConfig.Values site = site(resolver, path);
        return site != null && site.hasLibrary();
    }

    @Override
    public ValueLookup lookup(ResourceResolver resolver, String path) {
        SiteConfig.Values site = site(resolver, path);
        if (site == null || !site.hasLibrary()) {
            return ValueLookup.NONE;
        }
        Map<String, String> values = cache.valuesFor(resolver, site.library, site.version);
        return key -> key.startsWith(KEY_PREFIX) ? values.get(key.substring(KEY_PREFIX.length())) : null;
    }

    @Override
    public ContextListing list(ResourceResolver resolver, String path) {
        SiteConfig.Values site = site(resolver, path);
        if (site == null || !site.hasLibrary()) {
            return ContextListing.empty("This site has no design token library. Choose one in Tools > General > "
                    + "Configuration Browser > the site's configuration > Properties.");
        }
        TokenStore.Version v = TokenStore.version(resolver, site.library, site.version);
        if (v == null) {
            return ContextListing.empty("The site's design tokens (" + site.library + " " + site.version + ") are not there.");
        }
        TokenStore.Library lib = TokenStore.library(resolver, site.library);
        List<ContextItem> items = new ArrayList<>();
        for (DesignTokens.Token t : DesignTokens.parse(v.tokens).values()) {
            int dot = t.path.indexOf('.');
            items.add(ContextItem.of(KEY_PREFIX + t.path, t.value)
                    .label(t.path)
                    .type(t.type)
                    .description(t.description)
                    .group(dot < 0 ? "" : t.path.substring(0, dot)));
        }
        String source = (lib == null || lib.title.isEmpty() ? site.library : lib.title) + " " + v.name
                + (TokenStore.LATEST.equals(site.version) ? " · latest" : "");
        return ContextListing.of(items).source(source).emptyText("The library has no tokens.");
    }
}
