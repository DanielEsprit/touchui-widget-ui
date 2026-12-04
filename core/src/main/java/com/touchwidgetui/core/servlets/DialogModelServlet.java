package com.touchwidgetui.core.servlets;

import java.io.IOException;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;

import javax.servlet.Servlet;
import javax.servlet.http.HttpServletResponse;

import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.servlets.HttpConstants;
import org.apache.sling.api.servlets.SlingSafeMethodsServlet;
import org.apache.sling.servlets.annotations.SlingServletResourceTypes;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferencePolicyOption;

import com.adobe.granite.ui.components.ExpressionResolver;
import com.adobe.granite.ui.components.FormData;
import com.adobe.granite.ui.components.Value;
import com.day.cq.wcm.api.WCMFilteringResourceWrapper;
import com.day.cq.wcm.api.components.ComponentContext;
import com.touchwidgetui.core.dialog.DialogResolver;
import com.touchwidgetui.core.dialog.Dialogs;

/**
 * The dialog structure touch-widget-ui renders in the browser, resolved for one resource:
 *
 * <pre>GET /mnt/override/apps/&lt;component&gt;/_cq_dialog.twu.json&lt;content path&gt;?resourceType=&lt;type&gt;</pre>
 *
 * The request is set up the way /libs/cq/gui/components/authoring/dialog sets it up for the
 * dialog HTML (form values, content path, the cqDesign EL variable, granite:hide), so render
 * conditions and datasources see the same context as when Granite renders the dialog.
 * See {@link DialogResolver} for what is resolved.
 */
@Component(service = Servlet.class)
@SlingServletResourceTypes(
        resourceTypes = DialogModelServlet.DIALOG_TYPE,
        selectors = DialogModelServlet.SELECTOR,
        extensions = "json",
        methods = HttpConstants.METHOD_GET)
public class DialogModelServlet extends SlingSafeMethodsServlet {

    private static final long serialVersionUID = 1L;

    static final String DIALOG_TYPE = "cq/gui/components/authoring/dialog";
    static final String SELECTOR = "twu";

    @Reference(policyOption = ReferencePolicyOption.GREEDY)
    private transient ExpressionResolver expressionResolver;

    @Override
    protected void doGet(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        Resource dialog = request.getResource();
        Resource data = Dialogs.contentResource(request);
        if (data == null) {
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, "Give the content path as suffix (and ?resourceType= for a new resource)");
            return;
        }

        FormData.push(request, data.getValueMap(), FormData.NameNotFoundMode.CHECK_FRESHNESS);
        request.setAttribute(Value.CONTENTPATH_ATTRIBUTE, data.getPath());
        Object bypass = request.getAttribute(ComponentContext.BYPASS_COMPONENT_HANDLING_ON_INCLUDE_ATTRIBUTE);
        request.setAttribute(ComponentContext.BYPASS_COMPONENT_HANDLING_ON_INCLUDE_ATTRIBUTE, true);
        try {
            Resource content = dialog.getChild("content");
            if (content != null) {
                // sets the cqDesign variable for EL expressions and hides granite:hide nodes
                content = new WCMFilteringResourceWrapper(content, data, expressionResolver, request);
            }
            StringWriter json = new StringWriter();
            Dialogs.resolver(request, response, expressionResolver).write(dialog, content, json);

            response.setContentType("application/json");
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setHeader("Cache-Control", "private, no-store");
            response.getWriter().write(json.toString());
        } finally {
            if (bypass != null) {
                request.setAttribute(ComponentContext.BYPASS_COMPONENT_HANDLING_ON_INCLUDE_ATTRIBUTE, bypass);
            } else {
                request.removeAttribute(ComponentContext.BYPASS_COMPONENT_HANDLING_ON_INCLUDE_ATTRIBUTE);
            }
            request.removeAttribute(Value.CONTENTPATH_ATTRIBUTE);
            FormData.pop(request);
        }
    }
}
