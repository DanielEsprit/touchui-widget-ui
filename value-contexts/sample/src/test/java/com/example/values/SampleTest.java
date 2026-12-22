package com.example.values;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Locale;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import com.touchuiplus.contexts.ReferenceResolver;
import com.touchuiplus.contexts.TransformContext;
import com.touchuiplus.contexts.ValueTransforms;

import io.wcm.testing.mock.aem.junit5.AemContext;
import io.wcm.testing.mock.aem.junit5.AemContextExtension;

@ExtendWith(AemContextExtension.class)
class SampleTest {

    private final AemContext context = new AemContext();

    @Test
    void replacesReferencesLikeAPageWould() {
        context.create().page("/content/site");
        context.create().page("/content/site/en");
        context.create().page("/content/other");
        context.create().resource("/content/site/jcr:content/contact", "phone", "555 0100", "team", "Our Support Team!");

        ContactValueContext contact = new ContactValueContext();
        assertTrue(contact.isActive(context.resourceResolver(), "/content/site/en"));
        assertFalse(contact.isActive(context.resourceResolver(), "/content/other"));
        assertEquals("/content/site/jcr:content/contact", contact.list(context.resourceResolver(), "/content/site/en").source());

        ValueTransforms transforms = new ValueTransforms();
        transforms.add(new SlugTransform(), 0);
        ReferenceResolver references = new ReferenceResolver(
                namespace -> contact.lookup(context.resourceResolver(), "/content/site/en"), transforms,
                () -> new TransformContext(Locale.ENGLISH, "/content/site/en"));
        assertEquals("Call 555 0100 (our-support-team), fax ${contact:fax}",
                references.replace("Call ${contact:phone} (${contact:team|slug}), fax ${contact:fax}", v -> v));
    }
}
