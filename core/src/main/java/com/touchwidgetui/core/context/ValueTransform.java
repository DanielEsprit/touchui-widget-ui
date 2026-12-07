package com.touchwidgetui.core.context;

/**
 * A transform of a value: the <code>date:d MMM yyyy</code> in
 * <code>${page:lastModified|date:d MMM yyyy}</code>.
 *
 * <p>Register one as an OSGi service (<code>@Component(service = ValueTransform.class)</code>) and
 * it works in every namespace: in rendered pages, in the values dialogs show, and in the insert
 * menu's transform list. A service with the name of a built-in transform replaces it (higher
 * <code>service.ranking</code> wins between services).</p>
 */
public interface ValueTransform {

    /** What follows the '|': a lowercase letter, then letters, digits, - and _. */
    String name();

    /** Shown in the insert menu. */
    default String title() {
        return name();
    }

    /** What the argument is, shown in the menu ("" when it takes none), e.g. "pattern". */
    default String argument() {
        return "";
    }

    /** One line for the menu. */
    default String description() {
        return "";
    }

    /**
     * The value transformed.
     *
     * @param value    the value so far (never null; may be empty)
     * @param argument what follows the ':', or null when there is none
     * @param context  the locale and path of the content
     * @return the new value; null when the transform cannot apply (the reference then stays as
     *         written, so authors see it), e.g. a value that is not a date
     */
    String apply(String value, String argument, TransformContext context);
}
