package com.touchwidgetui.core.dialog;

import java.util.LinkedHashMap;
import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ValueMap;

/**
 * A rich field tooltip: a "fieldDescription" child node of a dialog field, in place of the
 * plain fieldDescription property.
 *
 * <pre>
 * &lt;title sling:resourceType="granite/ui/components/coral/foundation/form/textfield" ...&gt;
 *     &lt;fieldDescription jcr:primaryType="nt:unstructured"
 *         title="Page title"
 *         description="Shown as the H1 of the page."
 *         image="/content/dam/site/help/title.png"
 *         imageAlt="Where the title appears"
 *         ctaLabel="Read the style guide"
 *         ctaLink="/content/site/en/style-guide"
 *         ctaTarget="_blank"
 *         placement="left"/&gt;
 * &lt;/title&gt;
 * </pre>
 *
 * Written to the dialog JSON with the names above (aliases resolved: jcr:title, text,
 * jcr:description, fileReference, ctaText, ctaHref) plus what only the server knows:
 * "imageSrc" (the web rendition of a DAM asset, else the path as given), "ctaHref" (a page
 * path with ".html" added) and "twu:tooltip": true.
 */
final class RichTooltip {

    static final String NAME = "fieldDescription";
    static final String WEB_RENDITION = "jcr:content/renditions/cq5dam.web.1280.1280.jpeg";
    /** for the small images of rich list items */
    static final String THUMBNAIL_RENDITION = "jcr:content/renditions/cq5dam.thumbnail.140.100.png";

    private RichTooltip() {
    }

    /** True for a fieldDescription child that is a tooltip definition, not a dialog component. */
    static boolean isTooltip(Resource child) {
        return NAME.equals(child.getName()) && !child.getValueMap().containsKey(DialogResolver.RESOURCE_TYPE);
    }

    /**
     * The field's fieldDescription child node, if it has one. Looked up among the child nodes:
     * getChild() can also return a resource for a fieldDescription property.
     */
    static Resource childOf(Resource field) {
        if (field.getChild(NAME) == null) {
            return null;
        }
        for (Resource child : field.getChildren()) {
            if (isTooltip(child)) {
                return child;
            }
        }
        return null;
    }

    /** The tooltip's JSON properties, in a fixed order; empty values are left out. */
    static Map<String, Object> describe(Resource node, IncludeScope scope) {
        ValueMap p = node.getValueMap();
        Map<String, Object> out = new LinkedHashMap<>();
        put(out, "title", first(p, scope, "title", "jcr:title"));
        put(out, "description", first(p, scope, "description", "text", "jcr:description"));
        String image = first(p, scope, "image", "fileReference");
        put(out, "image", image);
        put(out, "imageSrc", imageSrc(node.getResourceResolver(), image));
        put(out, "imageAlt", first(p, scope, "imageAlt"));
        put(out, "ctaLabel", first(p, scope, "ctaLabel", "ctaText"));
        String link = first(p, scope, "ctaLink", "ctaHref");
        put(out, "ctaLink", link);
        put(out, "ctaHref", href(node.getResourceResolver(), link));
        put(out, "ctaTarget", first(p, scope, "ctaTarget"));
        put(out, "placement", first(p, scope, "placement"));
        out.put("twu:tooltip", Boolean.TRUE);
        return out;
    }

    /** A DAM asset's web rendition when it has one; anything else as given. */
    static String imageSrc(ResourceResolver resolver, String image) {
        return rendition(resolver, image, WEB_RENDITION);
    }

    /** A DAM asset's rendition when it has it; anything else as given. */
    static String rendition(ResourceResolver resolver, String image, String rendition) {
        if (image == null || !image.startsWith("/")) {
            return image;
        }
        Resource asset = resolver.getResource(image);
        if (asset != null && asset.getChild(rendition) != null) {
            return image + "/" + rendition.replace("jcr:content", "_jcr_content");
        }
        return image;
    }

    /** "/content/site/page" -&gt; "/content/site/page.html"; URLs, anchors and DAM paths unchanged. */
    static String href(ResourceResolver resolver, String link) {
        if (link == null || !link.startsWith("/content/") || link.startsWith("/content/dam/")) {
            return link;
        }
        String path = link.split("[?#]", 2)[0];
        String rest = link.substring(path.length());
        if (path.substring(path.lastIndexOf('/') + 1).contains(".")) {
            return link;
        }
        Resource page = resolver.getResource(path);
        return page == null ? link : path + ".html" + rest;
    }

    private static String first(ValueMap p, IncludeScope scope, String... names) {
        for (String name : names) {
            Object value = p.get(name);
            if (value != null) {
                Object applied = scope.apply(name, value);
                String s = applied == null ? "" : String.valueOf(applied).trim();
                if (!s.isEmpty()) {
                    return s;
                }
            }
        }
        return null;
    }

    private static void put(Map<String, Object> out, String key, Object value) {
        if (value != null) {
            out.put(key, value);
        }
    }
}
