package com.touchuiplus.projects.servlets;

import java.io.IOException;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import javax.servlet.Servlet;
import javax.servlet.http.HttpServletResponse;

import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.servlets.SlingAllMethodsServlet;
import org.apache.sling.servlets.annotations.SlingServletPaths;
import org.osgi.service.component.annotations.Component;

import com.day.cq.wcm.api.Page;
import com.day.cq.wcm.api.PageManager;
import com.touchuiplus.projects.Deployments;
import com.touchuiplus.projects.ProjectStore;
import com.touchuiplus.projects.Targets;
import com.touchuiplus.shared.JsonReader;
import com.touchuiplus.shared.JsonWriter;

/**
 * Content projects, for the page editor and Tools &gt; Content Projects.
 *
 * <pre>
 * GET  /bin/twu-content-projects/projects.json                     the projects
 * GET  ...?project=spring-launch                                 one project: components, fields, values
 *      (add download=true for the file another server can import)
 * GET  ...?entries=true[&amp;project=][&amp;q=words][&amp;type=...]          the components of all projects (or one) that match;
 *                                                                  with type, only those of a matching type
 *                                                                  (others=true: the others too, after them)
 * GET  ...?project=id&deployment=id                             what a deployment replaced, compared with the pages now
 * GET  ...?page=/content/site/en/page                            the components of a page that are in projects
 *
 * POST ... action=create        title, [description], [entry]     the created project
 *          action=update        project, title, description
 *          action=delete        project
 *          action=add           project, entry (JSON: type, title, path, pageTitle, origin, fields)
 *          action=remove        project, entry (id), [field]
 *          action=refresh       project, entry (id)              read its values from the page again
 *          action=import        json, [mode=copy|replace]
 *          action=preview       items (JSON), [linksFrom, linksTo]     what applying them would change; saves nothing
 *          action=apply         items, [linksFrom, linksTo], [create], [versions]
 *          action=rollback      project, deployment, items ([{component, names: [fields]}] of the GET above)
 *
 *      items: [{project, entry | source: {copied values}, target: component path, names: [fields]}]
 * </pre>
 *
 * Everything runs with the requesting user's session: nobody can read or change more here than in the page editor.
 */
@Component(service = Servlet.class)
@SlingServletPaths(ContentProjectsServlet.PATH)
public class ContentProjectsServlet extends SlingAllMethodsServlet {

    private static final long serialVersionUID = 1L;

    static final String PATH = "/bin/twu-content-projects/projects";

    @Override
    protected void doGet(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        String project = request.getParameter("project");
        String page = request.getParameter("page");
        try {
            if (request.getParameter("entries") != null) {
                send(response, entries(resolver, project, request.getParameter("q"), request.getParameter("type"),
                        "true".equals(request.getParameter("others"))));
            } else if (page != null) {
                send(response, one("components", ProjectStore.usage(resolver, page)));
            } else if (project != null && "true".equals(request.getParameter("download"))) {
                String json = ProjectStore.export(resolver, project);
                response.setHeader("Content-Disposition", "attachment; filename=\"" + project + ".content-project.json\"");
                write(response, json);
            } else if (project != null && request.getParameter("deployment") != null) {
                send(response, one("items", Deployments.compare(resolver, project, request.getParameter("deployment"))));
            } else if (project != null) {
                send(response, project(resolver, project));
            } else {
                send(response, projects(resolver));
            }
        } catch (IllegalArgumentException ex) {
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
        }
    }

    @Override
    protected void doPost(SlingHttpServletRequest request, SlingHttpServletResponse response) throws IOException {
        ResourceResolver resolver = request.getResourceResolver();
        try {
            send(response, action(request, resolver));
        } catch (IllegalArgumentException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_BAD_REQUEST, ex.getMessage());
        } catch (PersistenceException | RuntimeException ex) {
            resolver.revert();
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Cannot save: " + ex.getMessage());
        }
    }

    private static Object action(SlingHttpServletRequest request, ResourceResolver resolver) throws PersistenceException {
        String action = String.valueOf(request.getParameter("action"));
        String project = request.getParameter("project");
        String title = request.getParameter("title");
        String description = request.getParameter("description");
        String entry = request.getParameter("entry");
        switch (action) {
            case "create":
                project = ProjectStore.create(resolver, title, description);
                if (entry != null) {
                    ProjectStore.add(resolver, project, entry(resolver, entry));
                }
                break;
            case "update":
                ProjectStore.update(resolver, project, title, description);
                break;
            case "delete":
                ProjectStore.delete(resolver, project);
                resolver.commit();
                return projects(resolver);
            case "add":
                ProjectStore.add(resolver, project, entry(resolver, String.valueOf(entry)));
                break;
            case "remove":
                ProjectStore.remove(resolver, project, entry, request.getParameter("field"));
                break;
            case "refresh":
                ProjectStore.refresh(resolver, project, entry);
                break;
            case "import":
                project = ProjectStore.importProject(resolver, request.getParameter("json"), request.getParameter("mode"));
                break;
            case "preview": {
                Targets.Options options = options(request);
                List<Object> out = new ArrayList<>();
                items(resolver, request.getParameter("items")).forEach(i -> out.add(Targets.preview(resolver, i, options)));
                return one("items", out);
            }
            case "apply":
                return one("items", Targets.apply(resolver, items(resolver, request.getParameter("items")), options(request)));
            case "rollback":
                return one("items", Deployments.rollback(resolver, project, String.valueOf(request.getParameter("deployment")),
                        chosen(request.getParameter("items"))));
            default:
                throw new IllegalArgumentException("Unknown action: " + action);
        }
        resolver.commit();
        return project(resolver, project);
    }

    // ------------------------------------------------------------------ parameters

    /** Copied values, with the titles this server knows for their component and page. */
    private static ProjectStore.Entry entry(ResourceResolver resolver, String json) {
        ProjectStore.Entry e = ProjectStore.parseEntry(JsonReader.parseObject(json));
        Resource component = resolver.getResource(e.path);
        PageManager pages = resolver.adaptTo(PageManager.class);
        Page page = component == null || pages == null ? null : pages.getPage(e.page);
        if (page != null && e.pageTitle.isEmpty()) {
            e.pageTitle = page.getTitle() == null ? page.getName() : page.getTitle();
        }
        return e;
    }

    private static List<Targets.Item> items(ResourceResolver resolver, String json) {
        Object parsed = JsonReader.parse(json);
        if (!(parsed instanceof List) || ((List<?>) parsed).isEmpty()) {
            throw new IllegalArgumentException("Nothing was chosen");
        }
        List<Targets.Item> out = new ArrayList<>();
        for (Object o : (List<?>) parsed) {
            Map<?, ?> in = o instanceof Map ? (Map<?, ?>) o : new LinkedHashMap<>();
            Targets.Item item = new Targets.Item();
            item.target = Targets.checkPath((String) in.get("target"));
            item.entry = in.get("source") != null ? entry(resolver, text(in.get("source")))
                    : ProjectStore.entry(resolver, (String) in.get("project"), (String) in.get("entry"));
            if (in.get("names") instanceof List) {
                item.names = new ArrayList<>();
                ((List<?>) in.get("names")).forEach(n -> item.names.add(String.valueOf(n)));
            }
            out.add(item);
        }
        return out;
    }

    /** The fields to roll back, by component. */
    private static Map<String, List<String>> chosen(String json) {
        Object parsed = JsonReader.parse(json);
        Map<String, List<String>> out = new LinkedHashMap<>();
        for (Object o : parsed instanceof List ? (List<?>) parsed : new ArrayList<>()) {
            Map<?, ?> in = o instanceof Map ? (Map<?, ?>) o : new LinkedHashMap<>();
            List<String> names = new ArrayList<>();
            if (in.get("names") instanceof List) {
                ((List<?>) in.get("names")).forEach(n -> names.add(String.valueOf(n)));
            }
            out.put(String.valueOf(in.get("component")), names);
        }
        if (out.isEmpty()) {
            throw new IllegalArgumentException("Nothing was chosen");
        }
        return out;
    }

    private static Targets.Options options(SlingHttpServletRequest request) {
        Targets.Options options = new Targets.Options();
        options.create = "true".equals(request.getParameter("create"));
        options.versions = "true".equals(request.getParameter("versions"));
        String from = request.getParameter("linksFrom");
        String to = request.getParameter("linksTo");
        if (from != null && to != null && from.startsWith("/content/") && to.startsWith("/content/")) {
            options.linksFrom = from;
            options.linksTo = to;
        }
        return options;
    }

    // ------------------------------------------------------------------ JSON

    private static Map<String, Object> projects(ResourceResolver resolver) {
        return one("projects", ProjectStore.projects(resolver));
    }

    /** A project, and for components that are on this server whether they still have its values. */
    private static Object project(ResourceResolver resolver, String id) {
        Map<String, Object> project = ProjectStore.project(resolver, id);
        if (project == null) {
            throw new IllegalArgumentException("No content project \"" + id + "\"");
        }
        project.put("entries", withStates(resolver, ProjectStore.entries(resolver, id)));
        return project;
    }

    private static Map<String, Object> entries(ResourceResolver resolver, String project, String query, String type, boolean others) {
        List<ProjectStore.Entry> found = new ArrayList<>();
        for (ProjectStore.Entry e : ProjectStore.entries(resolver, project == null || project.isEmpty() ? null : project)) {
            if (query == null || query.trim().isEmpty() || ProjectStore.matches(e, query)) {
                found.add(e);
            }
        }
        List<Map<String, Object>> out = withStates(resolver, found);
        if (type != null && !type.isEmpty()) {
            out.forEach(e -> e.put("match", Targets.match(resolver, (String) e.get("type"), type)));
            if (!others) {
                out.removeIf(e -> "different".equals(e.get("match")));
            }
            List<String> order = Arrays.asList("exact", "similar", "different");
            out.sort(Comparator.comparingInt(e -> order.indexOf(e.get("match"))));
        }
        return one("entries", out);
    }

    private static List<Map<String, Object>> withStates(ResourceResolver resolver, List<ProjectStore.Entry> entries) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (ProjectStore.Entry e : entries) {
            Resource component = resolver.getResource(e.path);
            Map<String, Object> map = e.toMap();
            map.put("exists", component != null);
            map.put("states", component == null ? null : ProjectStore.states(component, e, null));
            out.add(map);
        }
        return out;
    }

    private static Map<String, Object> one(String name, Object value) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put(name, value);
        return out;
    }

    private static String text(Object value) {
        StringWriter out = new StringWriter();
        try {
            new JsonWriter(out).value(value);
        } catch (IOException ex) {
            throw new IllegalArgumentException(ex.getMessage());
        }
        return out.toString();
    }

    private static void send(SlingHttpServletResponse response, Object body) throws IOException {
        response.setHeader("Cache-Control", "no-store");
        write(response, text(body));
    }

    private static void write(SlingHttpServletResponse response, String json) throws IOException {
        response.setContentType("application/json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write(json);
    }
}
