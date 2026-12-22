package com.example.values;

import java.util.ArrayList;
import java.util.List;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ValueMap;
import org.osgi.service.component.annotations.Component;

import com.touchuiplus.contexts.ContextItem;
import com.touchuiplus.contexts.ContextListing;
import com.touchuiplus.contexts.ValueContext;
import com.touchuiplus.contexts.ValueLookup;

/**
 * ${contact:phone}, ${contact:email}, ...: the properties of the nearest "contact" node, on the
 * page the content is on or a page above it (/content/mysite/jcr:content/contact).
 */
@Component(service = ValueContext.class)
public class ContactValueContext implements ValueContext {

    @Override
    public String namespace() {
        return "contact";
    }

    @Override
    public String title() {
        return "Contact details";
    }

    @Override
    public String icon() {
        return "email";
    }

    @Override
    public String description() {
        return "The site's contact details";
    }

    /** Runs for every page request, so it stays cheap: pages of sites without contact details pass untouched. */
    @Override
    public boolean isActive(ResourceResolver resolver, String path) {
        return contact(resolver, path) != null;
    }

    /** What the menu offers. */
    @Override
    public ContextListing list(ResourceResolver resolver, String path) {
        Resource contact = contact(resolver, path);
        if (contact == null) {
            return ContextListing.empty("This site has no contact details.");
        }
        List<ContextItem> items = new ArrayList<>();
        for (String key : contact.getValueMap().keySet()) {
            if (!key.contains(":")) {
                items.add(ContextItem.of(key, contact.getValueMap().get(key, "")).group("Contact"));
            }
        }
        return ContextListing.of(items).source(contact.getPath());
    }

    /** The values when a page is rendered. */
    @Override
    public ValueLookup lookup(ResourceResolver resolver, String path) {
        Resource contact = contact(resolver, path);
        if (contact == null) {
            return ValueLookup.NONE;
        }
        ValueMap values = contact.getValueMap();
        return key -> key.contains(":") ? null : values.get(key, String.class); // null: the reference stays as written
    }

    private static Resource contact(ResourceResolver resolver, String path) {
        for (Resource r = path == null ? null : resolver.getResource(path); r != null; r = r.getParent()) {
            Resource contact = r.getChild("jcr:content/contact");
            if (contact != null) {
                return contact;
            }
        }
        return null;
    }
}
