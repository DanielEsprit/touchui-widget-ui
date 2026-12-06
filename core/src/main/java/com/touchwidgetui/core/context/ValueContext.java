package com.touchwidgetui.core.context;

import org.apache.sling.api.resource.ResourceResolver;

/**
 * A value context: a set of named values authors can insert into dialog fields, and that are
 * filled in when pages render.
 *
 * <p>Register an implementation as an OSGi service. Authors then see it in a dialog field's
 * right-click menu, <em>Insert value from context</em>; choosing an item stores a reference,</p>
 *
 * <pre>
 *     ${namespace:key}        e.g. ${design:token.forms.title.padding}, ${page:title}
 * </pre>
 *
 * <p>in the content. The reference is what is saved. The request filter
 * ({@link ContextValueFilter}) replaces it with {@link #lookup the value} when the content is
 * rendered as HTML or exported as <code>.model.json</code>, and the dialog shows the value in the
 * field. Rules for the parts:</p>
 * <ul>
 * <li><b>namespace</b>: {@link ContextReferences#NAMESPACE}, lowercase, unique: with two services
 *     for one namespace the one with the higher <code>service.ranking</code> wins.</li>
 * <li><b>key</b>: anything without whitespace, <code>{</code>, <code>}</code> or <code>$</code>;
 *     its meaning is up to the context (dots for hierarchy are a good habit).</li>
 * </ul>
 *
 * <p>Every method gets the requesting user's resource resolver and the <b>path</b> of the content
 * the values are for: a page or a resource under /content, or a configuration (/conf/...) when
 * the Touch X Widget - UI settings console asks. Return values as plain text: the filter escapes
 * them for HTML or JSON.</p>
 *
 * <p>Performance: {@link #lookup} runs for every response that holds a reference of the
 * namespace (once per response, then once per reference); cache what is expensive to compute and
 * clear the cache when the source changes.</p>
 *
 * @see ContextReferences
 * @see ContextItem
 */
public interface ValueContext {

    /** The namespace of the references, e.g. "design" for <code>${design:...}</code>. */
    String namespace();

    /** The name authors see in the menu, e.g. "Design tokens". */
    String title();

    /** A Coral icon name for the menu (default: brackets). */
    default String icon() {
        return "brackets";
    }

    /** One line about what the values are (shown in the menu; may be empty). */
    default String description() {
        return "";
    }

    /**
     * True when the context may have values for the content at the path. The filter only holds
     * back a response when some context is active for it, so return false when you know there
     * is nothing (default: always active).
     */
    default boolean isActive(ResourceResolver resolver, String path) {
        return true;
    }

    /** What the menu offers for the content at the path. Never null; may be {@link ContextListing#empty}. */
    ContextListing list(ResourceResolver resolver, String path);

    /**
     * The values for the content at the path, by key: called once per response (and per request
     * of the dialog's value display), then asked for each key the content refers to. Return
     * {@link ValueLookup#NONE} when there are none. A key without a value leaves the reference as
     * it is.
     */
    ValueLookup lookup(ResourceResolver resolver, String path);
}
