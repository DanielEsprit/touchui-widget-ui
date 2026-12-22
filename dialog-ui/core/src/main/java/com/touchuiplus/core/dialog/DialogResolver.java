package com.touchuiplus.core.dialog;

import java.io.IOException;
import java.io.Writer;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ValueMap;

import com.touchuiplus.shared.JsonWriter;

/**
 * Writes a dialog as JSON in the shape of Sling's .infinity.json, with everything that needs
 * the server already decided:
 * <ul>
 *   <li>nodes whose render condition fails are left out; for the ones that pass, the
 *       condition node is dropped. Conditions that cannot be evaluated stay in place.</li>
 *   <li>includes are replaced by their target, which keeps its real path in "twu:path"
 *       (and the include's "resourceType", when it sets one). Supported: the Coral 3 and the
 *       older foundation include, and the ACS Commons parameterised include, whose
 *       "parameters" and "namespace" are applied to the included tree ({@link IncludeScope})</li>
 *   <li>datasources are run and their resources written as the field's "items"; the
 *       "datasource" node is dropped</li>
 *   <li>nodes with cq:hideOnEdit are left out, as in the edit dialog</li>
 *   <li>a "fieldDescription" child node (a rich tooltip) is written in a normalised form and
 *       replaces a fieldDescription property of the same field ({@link RichTooltip})</li>
 * </ul>
 * The top-level object also carries "twu:resolved": true.
 */
public final class DialogResolver {

    static final String INCLUDE = "granite/ui/components/coral/foundation/include";
    /** Include types that take "path" (and optionally "resourceType") like the Coral 3 one. */
    static final java.util.Set<String> INCLUDE_TYPES = new java.util.HashSet<>(java.util.Arrays.asList(
            INCLUDE,
            "granite/ui/components/foundation/include",
            // ACS Commons parameterised include (both names in use)
            "acs-commons/granite/ui/components/include",
            "acs-commons/components/authoring/include"));
    static final String RESOURCE_TYPE = "sling:resourceType";
    static final String TWU_PATH = "twu:path";
    static final String[] CONDITION_NAMES = {"granite:rendercondition", "rendercondition"};
    /** guards against include cycles */
    static final int MAX_DEPTH = 64;

    private final DialogEvaluator evaluator;

    public DialogResolver(DialogEvaluator evaluator) {
        this.evaluator = evaluator;
    }

    /**
     * @param dialog  the cq:dialog resource
     * @param content its "content" child as the form should see it (wrapped for granite:hide
     *                and EL variables by the caller), or null to use the dialog's own child
     */
    public void write(Resource dialog, Resource content, Writer out) throws IOException {
        JsonWriter w = new JsonWriter(out);
        w.beginObject();
        writeProperties(w, dialog.getValueMap(), Collections.emptyMap(), IncludeScope.NONE, null);
        w.name("twu:resolved").value(true);
        for (Resource child : dialog.getChildren()) {
            if ("content".equals(child.getName())) {
                writeNode(w, "content", content != null ? content : child, 1, Collections.emptyMap(), IncludeScope.NONE);
            } else {
                writeRaw(w, child.getName(), child, 1, IncludeScope.NONE);
            }
        }
        w.endObject();
    }

    private void writeNode(JsonWriter w, String key, Resource node, int depth, Map<String, Object> overrides,
                           IncludeScope scope) throws IOException {
        if (depth > MAX_DEPTH || node.getValueMap().get("cq:hideOnEdit", false)) {
            return;
        }
        Resource condition = conditionOf(node);
        boolean conditionDecided = false;
        if (condition != null) {
            Boolean rendered = evaluator.isRendered(node);
            if (Boolean.FALSE.equals(rendered)) {
                return;
            }
            conditionDecided = rendered != null;
        }

        ValueMap props = node.getValueMap();
        if (INCLUDE_TYPES.contains(normalizeType(props.get(RESOURCE_TYPE, String.class)))) {
            String includeType = normalizeType(props.get(RESOURCE_TYPE, String.class));
            IncludeScope inner = includeType.startsWith("acs-commons/") ? scope.enter(node) : scope;
            String path = (String) scope.apply("path", props.get("path", String.class));
            Resource target = path == null ? null : evaluator.includeTarget(node, path);
            if (target != null) {
                String type = props.get("resourceType", String.class);
                Map<String, Object> targetOverrides = new java.util.LinkedHashMap<>();
                targetOverrides.put(TWU_PATH, target.getPath());
                if (type != null) {
                    targetOverrides.put(RESOURCE_TYPE, type);
                }
                writeNode(w, key, target, depth + 1, targetOverrides, inner);
            }
            return;
        }

        Resource datasource = node.getChild("datasource");
        List<Resource> items = null;
        if (datasource != null && datasource.getValueMap().containsKey(RESOURCE_TYPE)) {
            items = evaluator.dataSource(datasource, node);
        }

        boolean richTooltip = RichTooltip.childOf(node) != null;

        w.name(key).beginObject();
        writeProperties(w, props, overrides, scope, richTooltip ? RichTooltip.NAME : null);
        writeListItemImage(w, node, props, scope);
        for (Resource child : node.getChildren()) {
            String name = child.getName();
            if (conditionDecided && condition.getName().equals(name)) {
                continue;
            }
            if (richTooltip && RichTooltip.NAME.equals(name)) {
                w.name(RichTooltip.NAME).beginObject();
                for (Map.Entry<String, Object> e : RichTooltip.describe(child, scope).entrySet()) {
                    w.name(e.getKey()).value(e.getValue());
                }
                w.endObject();
                continue;
            }
            if (items != null && ("datasource".equals(name) || "items".equals(name))) {
                continue;
            }
            if (condition != null && condition.getName().equals(name)) {
                writeRaw(w, name, child, depth + 1, scope);
            } else {
                writeNode(w, name, child, depth + 1, Collections.emptyMap(), scope);
            }
        }
        if (items != null) {
            w.name("items").beginObject();
            int i = 0;
            for (Resource item : items) {
                writeNode(w, "item" + i++, item, depth + 2, Collections.emptyMap(), scope);
            }
            w.endObject();
        }
        w.endObject();
    }

    /** A subtree written as it is (render condition definitions, non-content dialog children). */
    private void writeRaw(JsonWriter w, String key, Resource node, int depth, IncludeScope scope) throws IOException {
        if (depth > MAX_DEPTH) {
            return;
        }
        w.name(key).beginObject();
        writeProperties(w, node.getValueMap(), Collections.emptyMap(), scope, null);
        for (Resource child : node.getChildren()) {
            writeRaw(w, child.getName(), child, depth + 1, scope);
        }
        w.endObject();
    }

    /**
     * An option of a select or autocomplete (a node under "items") with an "image": the
     * thumbnail to show in the list, as "imageSrc".
     */
    private static void writeListItemImage(JsonWriter w, Resource node, ValueMap props, IncludeScope scope)
            throws IOException {
        Object image = props.get("image");
        if (!(image instanceof String) || props.containsKey("imageSrc")) {
            return;
        }
        // from the path: datasource items are synthetic resources, some without one
        String nodePath = node.getPath();
        String parent = nodePath == null ? null : org.apache.sling.api.resource.ResourceUtil.getParent(nodePath);
        if (parent == null || !"items".equals(org.apache.sling.api.resource.ResourceUtil.getName(parent))) {
            return;
        }
        Object path = scope.apply("image", image);
        if (path instanceof String && !((String) path).trim().isEmpty()) {
            w.name("imageSrc").value(RichTooltip.rendition(node.getResourceResolver(), ((String) path).trim(),
                    RichTooltip.THUMBNAIL_RENDITION));
        }
    }

    /** @param skip a property left out (one a child node of the same name replaces), or null */
    private static void writeProperties(JsonWriter w, ValueMap props, Map<String, Object> overrides,
                                        IncludeScope scope, String skip) throws IOException {
        for (Map.Entry<String, Object> e : props.entrySet()) {
            if (!overrides.containsKey(e.getKey()) && !e.getKey().equals(skip) && JsonWriter.isWritable(e.getValue())) {
                w.name(e.getKey()).value(scope.apply(e.getKey(), e.getValue()));
            }
        }
        for (Map.Entry<String, Object> e : overrides.entrySet()) {
            w.name(e.getKey()).value(e.getValue());
        }
    }

    /** The node's render condition, as Granite finds it: granite:rendercondition, then rendercondition. */
    static Resource conditionOf(Resource node) {
        for (String name : CONDITION_NAMES) {
            Resource child = node.getChild(name);
            if (child != null && child.getValueMap().containsKey(RESOURCE_TYPE)) {
                return child;
            }
        }
        return null;
    }

    static String normalizeType(String type) {
        if (type == null) {
            return null;
        }
        return type.replaceFirst("^/(libs|apps)/", "");
    }
}
