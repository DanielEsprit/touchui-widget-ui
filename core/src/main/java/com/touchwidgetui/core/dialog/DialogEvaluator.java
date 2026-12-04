package com.touchwidgetui.core.dialog;

import java.util.List;

import org.apache.sling.api.resource.Resource;

/**
 * The parts of a dialog only the server can decide. {@link DispatchingEvaluator} answers them
 * the way Granite does when it renders the dialog HTML; tests use simple fakes.
 */
public interface DialogEvaluator {

    /**
     * Evaluate the render condition of a dialog node (its granite:rendercondition or
     * rendercondition child).
     *
     * @return true or false, or null when it cannot be decided here: the condition is then
     *         left in the output and the browser asks for the server-rendered dialog instead
     */
    Boolean isRendered(Resource component);

    /**
     * Run a datasource.
     *
     * @param datasource the field's datasource child
     * @param component  the field that owns it
     * @return the item resources, or null when the datasource cannot be run here (the browser
     *         then renders that one field on the server)
     */
    List<Resource> dataSource(Resource datasource, Resource component);

    /**
     * Resolve the target of a granite/ui/components/coral/foundation/include node.
     *
     * @return the resource to render in its place, or null when there is none
     */
    Resource includeTarget(Resource include, String path);
}
