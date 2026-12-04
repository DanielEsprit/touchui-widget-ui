package com.touchwidgetui.core.dialog;

import java.io.IOException;
import java.io.PrintWriter;
import java.io.Writer;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

import javax.servlet.RequestDispatcher;
import javax.servlet.ServletOutputStream;
import javax.servlet.WriteListener;

import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.wrappers.SlingHttpServletResponseWrapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.adobe.granite.ui.components.ExpressionResolver;
import com.adobe.granite.ui.components.FilteringResourceWrapper;
import com.adobe.granite.ui.components.ds.DataSource;
import com.adobe.granite.ui.components.rendercondition.RenderCondition;
import com.adobe.granite.ui.components.rendercondition.RenderConditionHelper;

/**
 * Evaluates render conditions and datasources the way Granite does while rendering a dialog:
 * the condition or datasource resource is included, and its script leaves the result in a
 * request attribute named after the result type. Anything the scripts write is discarded.
 */
final class DispatchingEvaluator implements DialogEvaluator {

    private static final Logger LOG = LoggerFactory.getLogger(DispatchingEvaluator.class);

    private final SlingHttpServletRequest request;
    private final SlingHttpServletResponse discarding;
    private final ExpressionResolver expressionResolver;

    DispatchingEvaluator(SlingHttpServletRequest request, SlingHttpServletResponse response,
                         ExpressionResolver expressionResolver) {
        this.request = request;
        this.discarding = new DiscardingResponse(response);
        this.expressionResolver = expressionResolver;
    }

    @Override
    public Boolean isRendered(Resource component) {
        try {
            RenderCondition condition = new RenderConditionHelper(request, discarding).getRenderCondition(component);
            return condition == null ? null : condition.check();
        } catch (Exception | LinkageError e) {
            LOG.debug("Render condition of {} left to the client", component.getPath(), e);
            return null;
        }
    }

    @Override
    public List<Resource> dataSource(Resource datasource, Resource component) {
        String attribute = DataSource.class.getName();
        Object previous = request.getAttribute(attribute);
        request.removeAttribute(attribute);
        try {
            // Include it as .html, the way it runs inside the HTML dialog: with this request's
            // ".twu.json" the default JSON renderer would answer instead of the datasource script.
            // The suffix (the content path) is kept, since many datasources read it.
            String suffix = request.getRequestPathInfo().getSuffix();
            RequestDispatcher dispatcher = request.getRequestDispatcher(
                    datasource.getPath() + ".html" + (suffix != null ? suffix : ""));
            if (dispatcher == null) {
                return null;
            }
            dispatcher.include(request, discarding);
            Object result = request.getAttribute(attribute);
            if (!(result instanceof DataSource)) {
                LOG.debug("Datasource {} set no result", datasource.getPath());
                return null;
            }
            List<Resource> items = new ArrayList<>();
            Iterator<Resource> it = ((DataSource) result).iterator();
            while (it != null && it.hasNext()) {
                items.add(it.next());
            }
            return items;
        } catch (Exception | LinkageError e) {
            LOG.debug("Datasource {} left to the client", datasource.getPath(), e);
            return null;
        } finally {
            if (previous != null) {
                request.setAttribute(attribute, previous);
            } else {
                request.removeAttribute(attribute);
            }
        }
    }

    @Override
    public Resource includeTarget(Resource include, String path) {
        Resource target = request.getResourceResolver().getResource(path);
        if (target == null) {
            return null;
        }
        // granite:hide expressions inside the included tree apply as well
        return expressionResolver != null ? new FilteringResourceWrapper(target, expressionResolver, request) : target;
    }

    /** Lets included scripts run without writing into the JSON response. */
    static final class DiscardingResponse extends SlingHttpServletResponseWrapper {

        private final PrintWriter writer = new PrintWriter(new Writer() {
            @Override
            public void write(char[] buf, int off, int len) {
                // discarded
            }

            @Override
            public void flush() {
                // nothing buffered
            }

            @Override
            public void close() {
                // nothing to close
            }
        });

        private final ServletOutputStream stream = new ServletOutputStream() {
            @Override
            public void write(int b) {
                // discarded
            }

            @Override
            public boolean isReady() {
                return true;
            }

            @Override
            public void setWriteListener(WriteListener listener) {
                // synchronous only
            }
        };

        DiscardingResponse(SlingHttpServletResponse response) {
            super(response);
        }

        @Override
        public PrintWriter getWriter() {
            return writer;
        }

        @Override
        public ServletOutputStream getOutputStream() {
            return stream;
        }

        @Override
        public void flushBuffer() {
            // nothing to flush
        }

        @Override
        public void setContentType(String type) {
            // the JSON response keeps its own
        }

        @Override
        public void setStatus(int sc) {
            // an included script cannot change the response status
        }

        @Override
        public void sendError(int sc) throws IOException {
            // ignored, see setStatus
        }

        @Override
        public void sendError(int sc, String msg) throws IOException {
            // ignored, see setStatus
        }
    }
}
