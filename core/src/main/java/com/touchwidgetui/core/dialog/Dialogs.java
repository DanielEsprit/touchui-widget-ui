package com.touchwidgetui.core.dialog;

import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.SyntheticResource;

import com.adobe.granite.ui.components.ExpressionResolver;

/** Request helpers shared by the servlet and its tests. */
public final class Dialogs {

    private Dialogs() {
    }

    /**
     * The resource the dialog edits, from the request suffix as the dialog JSP reads it. A path
     * that does not exist yet (a component just dropped on the page) becomes a synthetic
     * resource of the ?resourceType= type. Null when neither is given.
     */
    public static Resource contentResource(SlingHttpServletRequest request) {
        String path = request.getRequestPathInfo().getSuffix();
        if (path == null || path.isEmpty()) {
            return null;
        }
        ResourceResolver resolver = request.getResourceResolver();
        Resource data = resolver.getResource(path);
        if (data != null) {
            return data;
        }
        String type = request.getParameter("resourceType");
        if (type == null || type.isEmpty() || "undefined".equals(type)) {
            return null;
        }
        return new SyntheticResource(resolver, path, type);
    }

    /** A resolver that evaluates conditions and datasources by including them, as Granite does. */
    public static DialogResolver resolver(SlingHttpServletRequest request, SlingHttpServletResponse response,
                                          ExpressionResolver expressionResolver) {
        return new DialogResolver(new DispatchingEvaluator(request, response, expressionResolver));
    }
}
