package com.touchwidgetui.core.context;

import java.io.ByteArrayOutputStream;
import java.io.CharArrayWriter;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.io.UnsupportedEncodingException;
import java.nio.charset.StandardCharsets;
import java.util.function.Function;

import javax.servlet.Filter;
import javax.servlet.FilterChain;
import javax.servlet.FilterConfig;
import javax.servlet.ServletException;
import javax.servlet.ServletOutputStream;
import javax.servlet.ServletRequest;
import javax.servlet.ServletResponse;
import javax.servlet.WriteListener;
import javax.servlet.http.HttpServletResponseWrapper;

import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.request.RequestPathInfo;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

/**
 * Replaces value context references (<code>${namespace:key}</code>, e.g.
 * <code>${design:token.forms.title.padding}</code>) with their values, asking the
 * {@link ValueContext} registered for each namespace (see {@link ValueContexts}), in:
 *
 * <ul>
 * <li>pages and components under /content as HTML (values HTML-escaped)</li>
 * <li>Sling Model exports under /content (<code>.model.json</code>; values escaped for JSON strings)</li>
 * <li>the dialog settings the page editor loads (<code>/bin/touch-widget-ui/config.json?path=...</code>)</li>
 * </ul>
 *
 * Content keeps the reference; only the response carries the value. A reference whose namespace
 * has no context, or whose key has no value, is left as it is. A response is only held back when
 * some context is active for its content; one without a reference passes unchanged.
 */
@Component(service = Filter.class, property = {
        "sling.filter.scope=REQUEST",
        "sling.filter.pattern=(/content/.*|/bin/touch-widget-ui/config)",
        "service.ranking:Integer=-2500"
})
public class ContextValueFilter implements Filter {

    static final String CONFIG_PATH = "/bin/touch-widget-ui/config";

    @Reference
    private ValueContexts contexts;

    @Override
    public void init(FilterConfig filterConfig) {
        // nothing to set up
    }

    @Override
    public void destroy() {
        // nothing to release
    }

    @Override
    public void doFilter(ServletRequest req, ServletResponse res, FilterChain chain) throws IOException, ServletException {
        if (!(req instanceof SlingHttpServletRequest) || !(res instanceof SlingHttpServletResponse)) {
            chain.doFilter(req, res);
            return;
        }
        SlingHttpServletRequest request = (SlingHttpServletRequest) req;
        SlingHttpServletResponse response = (SlingHttpServletResponse) res;
        Target target = target(request);
        if (target == null || !contexts.anyActive(request.getResourceResolver(), target.contentPath)) {
            chain.doFilter(request, response);
            return;
        }
        BufferedResponse buffered = new BufferedResponse(response);
        chain.doFilter(request, buffered);
        buffered.finish(contexts.references(request.getResourceResolver(), target.contentPath),
                target.json ? ContextValueFilter::escapeJson : ContextValueFilter::escapeHtml,
                target.json ? ContextValueFilter::unescapeJson : ContextValueFilter::unescapeHtml);
    }

    /** What to rewrite: the content path whose values apply, and whether the response is JSON. */
    static final class Target {
        final String contentPath;
        final boolean json;

        Target(String contentPath, boolean json) {
            this.contentPath = contentPath;
            this.json = json;
        }
    }

    static Target target(SlingHttpServletRequest request) {
        if (!"GET".equals(request.getMethod()) && !"HEAD".equals(request.getMethod())) {
            return null;
        }
        RequestPathInfo info = request.getRequestPathInfo();
        String path = info.getResourcePath();
        String extension = info.getExtension();
        if (CONFIG_PATH.equals(path)) {
            String contentPath = request.getParameter("path");
            return contentPath != null && contentPath.startsWith("/content/") ? new Target(contentPath, true) : null;
        }
        if (path == null || !path.startsWith("/content/")) {
            return null;
        }
        if ("html".equals(extension) || "htm".equals(extension)) {
            return new Target(path, false);
        }
        if ("json".equals(extension) && hasSelector(info, "model")) {
            return new Target(path, true);
        }
        return null;
    }

    private static boolean hasSelector(RequestPathInfo info, String selector) {
        for (String s : info.getSelectors()) {
            if (selector.equals(s)) {
                return true;
            }
        }
        return false;
    }

    /** For HTML text and attribute values. */
    public static String escapeHtml(String value) {
        StringBuilder sb = new StringBuilder(value.length() + 8);
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '&':
                    sb.append("&amp;");
                    break;
                case '<':
                    sb.append("&lt;");
                    break;
                case '>':
                    sb.append("&gt;");
                    break;
                case '"':
                    sb.append("&quot;");
                    break;
                case '\'':
                    sb.append("&#39;");
                    break;
                default:
                    sb.append(c);
            }
        }
        return sb.toString();
    }

    /** For inside a JSON string (the reference itself sits in one). */
    /**
     * HTML text as written: entities (named ones of HTML escaping, and numeric ones) decoded. The
     * page's own escaping reaches a reference's transform arguments (|default:&lt;none&gt;) before
     * the filter does; they are decoded before the transforms run.
     */
    public static String unescapeHtml(String text) {
        if (text == null || text.indexOf('&') < 0) {
            return text;
        }
        StringBuilder sb = new StringBuilder(text.length());
        int i = 0;
        while (i < text.length()) {
            char c = text.charAt(i);
            int semi = c == '&' ? text.indexOf(';', i) : -1;
            if (semi > i + 1 && semi - i <= 10) {
                String entity = text.substring(i + 1, semi);
                String decoded = null;
                if ("amp".equals(entity)) {
                    decoded = "&";
                } else if ("lt".equals(entity)) {
                    decoded = "<";
                } else if ("gt".equals(entity)) {
                    decoded = ">";
                } else if ("quot".equals(entity)) {
                    decoded = "\"";
                } else if ("apos".equals(entity)) {
                    decoded = "'";
                } else if ("nbsp".equals(entity)) {
                    decoded = "\u00a0";
                } else if (entity.startsWith("#")) {
                    try {
                        int code = entity.startsWith("#x") || entity.startsWith("#X")
                                ? Integer.parseInt(entity.substring(2), 16) : Integer.parseInt(entity.substring(1));
                        decoded = new String(Character.toChars(code));
                    } catch (IllegalArgumentException ex) {
                        decoded = null;
                    }
                }
                if (decoded != null) {
                    sb.append(decoded);
                    i = semi + 1;
                    continue;
                }
            }
            sb.append(c);
            i++;
        }
        return sb.toString();
    }

    /** A JSON string's content as written: its escapes (\", \\, \n, \u003C...) decoded. */
    public static String unescapeJson(String text) {
        if (text == null || text.indexOf('\\') < 0) {
            return text;
        }
        StringBuilder sb = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c != '\\' || i + 1 >= text.length()) {
                sb.append(c);
                continue;
            }
            char n = text.charAt(++i);
            switch (n) {
                case 'n':
                    sb.append('\n');
                    break;
                case 't':
                    sb.append('\t');
                    break;
                case 'r':
                    sb.append('\r');
                    break;
                case 'b':
                    sb.append('\b');
                    break;
                case 'f':
                    sb.append('\f');
                    break;
                case 'u':
                    if (i + 4 < text.length()) {
                        try {
                            sb.append((char) Integer.parseInt(text.substring(i + 1, i + 5), 16));
                            i += 4;
                            break;
                        } catch (NumberFormatException ex) {
                            // not an escape: as written
                        }
                    }
                    sb.append('\\').append(n);
                    break;
                default:
                    sb.append(n); // \" \\ \/
            }
        }
        return sb.toString();
    }

    public static String escapeJson(String value) {
        StringBuilder sb = new StringBuilder(value.length() + 8);
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '"' || c == '\\') {
                sb.append('\\').append(c);
            } else if (c < 0x20 || c == '<' || c == '>' || c == '&' || c == ' ' || c == ' ') {
                sb.append(String.format("\\u%04x", (int) c));
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    /**
     * Holds the body until the request is done, then writes it with the references replaced.
     * Content-Length set by the servlet is dropped (the length changes).
     */
    static final class BufferedResponse extends HttpServletResponseWrapper {

        private final SlingHttpServletResponse response;
        private CharArrayWriter chars;
        private PrintWriter writer;
        private ByteArrayOutputStream bytes;
        private ServletOutputStream stream;

        BufferedResponse(SlingHttpServletResponse response) {
            super(response);
            this.response = response;
        }

        @Override
        public PrintWriter getWriter() throws IOException {
            if (stream != null) {
                throw new IllegalStateException("getOutputStream() was called");
            }
            if (writer == null) {
                chars = new CharArrayWriter(8192);
                writer = new PrintWriter(chars);
            }
            return writer;
        }

        @Override
        public ServletOutputStream getOutputStream() throws IOException {
            if (writer != null) {
                throw new IllegalStateException("getWriter() was called");
            }
            if (stream == null) {
                bytes = new ByteArrayOutputStream(8192);
                stream = new ServletOutputStream() {
                    @Override
                    public boolean isReady() {
                        return true;
                    }

                    @Override
                    public void setWriteListener(WriteListener listener) {
                        // blocking only
                    }

                    @Override
                    public void write(int b) {
                        bytes.write(b);
                    }

                    @Override
                    public void write(byte[] b, int off, int len) {
                        bytes.write(b, off, len);
                    }
                };
            }
            return stream;
        }

        @Override
        public void setContentLength(int len) {
            // the body changes length
        }

        @Override
        public void setContentLengthLong(long len) {
            // the body changes length
        }

        @Override
        public void setHeader(String name, String value) {
            if (!"Content-Length".equalsIgnoreCase(name)) {
                super.setHeader(name, value);
            }
        }

        @Override
        public void addHeader(String name, String value) {
            if (!"Content-Length".equalsIgnoreCase(name)) {
                super.addHeader(name, value);
            }
        }

        @Override
        public void flushBuffer() {
            // held until finish()
        }

        @Override
        public void resetBuffer() {
            if (chars != null) {
                chars.reset();
            }
            if (bytes != null) {
                bytes.reset();
            }
        }

        @Override
        public void reset() {
            super.reset();
            resetBuffer();
        }

        /** Write the held body, with the references replaced when it is text. */
        void finish(ReferenceResolver values, Function<String, String> escape, Function<String, String> unescape) throws IOException {
            if (writer != null) {
                writer.flush();
                String body = values.replace(chars.toString(), escape, unescape);
                response.getWriter().write(body);
                response.getWriter().flush();
            } else if (bytes != null) {
                String type = getContentType();
                if (type != null && (type.startsWith("text/") || type.contains("json") || type.contains("javascript"))) {
                    String charset = getCharacterEncoding() == null ? StandardCharsets.UTF_8.name() : getCharacterEncoding();
                    String body;
                    try {
                        body = bytes.toString(charset);
                    } catch (UnsupportedEncodingException ex) {
                        body = bytes.toString(StandardCharsets.UTF_8.name());
                        charset = StandardCharsets.UTF_8.name();
                    }
                    String replaced = values.replace(body, escape, unescape);
                    if (replaced != body) {
                        OutputStreamWriter out = new OutputStreamWriter(response.getOutputStream(), charset);
                        out.write(replaced);
                        out.flush();
                        return;
                    }
                }
                bytes.writeTo(response.getOutputStream());
                response.getOutputStream().flush();
            }
        }
    }
}
