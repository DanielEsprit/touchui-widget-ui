# Value contexts: your own values in dialog fields

Authors can insert a value from a *context* into any text field of a dialog: right-click the field >
**Insert value from context** (or Ctrl/Cmd + Shift + Space). What is stored is a **reference**:

```
${namespace:key}          ${design:token.forms.title.padding}     ${page:title}
```

When the page is rendered, the server replaces each reference with its value. Design tokens are one
context (namespace `design`). The set of contexts is open: any OSGi service that implements
`com.touchwidgetui.core.context.ValueContext` adds a tab to the menu and its values to rendered pages.
You do not touch the menu, the filter or the servlet.

The layers are drawn in [value-contexts-layers.pdf](value-contexts-layers.pdf).

```
 Dialog field ──right-click──> Insert menu (contextmenu.ts)
     │                              │  GET /bin/touch-widget-ui/context.json[?path=]                     which contexts
     │                              │  GET /bin/touch-widget-ui/context.json?namespace=<ns>&path=<page>   what one offers
     │  saves ${ns:key}             ▼
     │                         ContextServlet ──> ValueContexts (registry) ──> your ValueContext.list()
     ▼
 /content/... (the reference is stored)
     │
     │  GET /content/....html | .model.json | /bin/touch-widget-ui/config.json?path=
     ▼
 ContextValueFilter ──> ValueContexts.lookups() ──> your ValueContext.lookup().value(key)
     │
     ▼
 HTML / JSON with the value (escaped for HTML or JSON)
```

## The reference syntax

| Part | Rule | Examples |
|------|------|----------|
| namespace | a lowercase letter, then up to 63 lowercase letters, digits, `-` or `_` | `design`, `page`, `product-info`, `dam_meta` |
| key | at least one character, none of them whitespace, `{`, `}` or `$` | `title`, `token.color.brand.primary`, `sku/1234`, `price:EUR` |

The pattern, in Java (`ContextReferences.REFERENCE`) and in the browser (`TouchWidgetUI.references.pattern`):

```
\$\{([a-z][a-z0-9_-]{0,63}):([^{}$\s]+?)\}
```

A reference with no value (unknown namespace, unknown key, a context that returns `null`) stays in the output as
written. Dialogs show it in red, so authors can see it.

## Writing a context: the pattern

One class in your project's core bundle. Copy `com.touchwidgetui.core.context.example.PageValueContext`, or
start from this outline:

```java
package com.mysite.core.context;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import com.touchwidgetui.core.context.ContextItem;
import com.touchwidgetui.core.context.ContextListing;
import com.touchwidgetui.core.context.ValueContext;
import com.touchwidgetui.core.context.ValueLookup;

@Component(service = ValueContext.class)
public class ContactValueContext implements ValueContext {

    @Reference
    private ContactService contacts;          // wherever your values live

    // 1. Who it is: the menu tab and the references' namespace
    @Override public String namespace()   { return "contact"; }
    @Override public String title()       { return "Contact details"; }
    @Override public String icon()        { return "email"; }        // a Coral icon name
    @Override public String description() { return "The site's support contact"; }

    // 2. Whether it may have values for this content. The filter skips content no context is active for,
    //    and the menu lists inactive contexts last.
    @Override
    public boolean isActive(ResourceResolver resolver, String path) {
        return path.startsWith("/content/mysite") || path.startsWith("/conf/mysite");
    }

    // 3. What the menu offers for a field (path: the page, or the /conf of the settings console)
    @Override
    public ContextListing list(ResourceResolver resolver, String path) {
        Map<String, String> values = contacts.forSite(resolver, path);   // key -> value
        if (values.isEmpty()) {
            return ContextListing.empty("This site has no contact details. Add them in ...");
        }
        List<ContextItem> items = new ArrayList<>();
        values.forEach((key, value) -> items.add(
                ContextItem.of(key, value)          // inserts ${contact:<key>}
                        .label(key)                 // shown in the list (default: the key)
                        .group("Support")           // a heading in the list (optional)
                        .type("text")               // "color" shows a swatch (optional)
                        .description("...")));      // a tooltip (optional)
        return ContextListing.of(items).source("Support desk");          // the line above the list
    }

    // 4. The values when the content is rendered: called once per request and namespace
    @Override
    public ValueLookup lookup(ResourceResolver resolver, String path) {
        Map<String, String> values = contacts.forSite(resolver, path);
        return values::get;                     // null: no value, the reference stays
    }
}
```

That is all. Deploy the bundle. The menu shows a **Contact details** tab, `${contact:phone}` is saved, and pages
render the phone number.

### The contract

| Method | Called by | When | Notes |
|--------|-----------|------|-------|
| `namespace()` | registry | at bind time | Must match the namespace rule. Two services with the same namespace: the one with the higher `service.ranking` wins, so you can replace a context by ranking yours higher. |
| `title()`, `icon()`, `description()` | servlet | when the menu opens | `icon` is a Coral UI icon name (`brackets` by default). |
| `isActive(resolver, path)` | filter, servlet | each filtered request; when the menu opens | Default `true`. Keep it cheap: it runs on every page request under `/content`. Return `false` when you know there is nothing, so pages are not buffered for nothing. |
| `list(resolver, path)` | servlet | when an author opens your tab | Can be slower: one call per tab opened. Return `ContextListing.empty("why")` to explain an empty list. |
| `lookup(resolver, path)` | filter, servlet | once per rendered response that holds one of your references, and for the dialog overlay | Return a `ValueLookup` (a `key -> value` function). Do the expensive work here, once; the function is then called for each reference. `ValueLookup.NONE` means nothing. |

**`path`** is the content the value is for:

- `/content/...` in the page editor and on rendered pages. It is the page's path, or a resource inside a page;
  walk up to the page if you need it.
- `/conf/...` in the settings console (a site configuration's own dialog settings).

**`resolver`** is the requesting user's resource resolver. Read with it, not with a service user, so authors and
visitors only see values they may read. If you must read with a service user, decide yourself what may be shown.

**Values are plain text.** The filter escapes them for where they land: HTML text and attributes in pages, JSON
strings in `.model.json`. Do not return markup. A value containing `${...}` is not resolved again.

**Exceptions** thrown by `list` or `lookup` are logged and treated as "no values". They never break a page.

### Caching

The filter asks your context once per response. If computing values is expensive (a query, a remote call,
parsing a file), cache them yourself and clear the cache on change. `DesignTokenContext` does this through
`DesignTokenResolver`: one map per library version, cleared by a resource change listener. Dispatcher and
browser caching of the rendered page apply as usual. A value that must always be fresh needs the page not to be
cached.

### Turning a context on and off

- **Always on**: `@Component(service = ValueContext.class)`.
- **Only with a configuration**: add `configurationPolicy = ConfigurationPolicy.REQUIRE`, then add an OSGi
  configuration for the class's PID (in `ui.config`, per run mode). The example `PageValueContext` works like
  this. To try it, create an (empty) configuration:

  ```
  ui.config/src/main/content/jcr_root/apps/mysite/osgiconfig/config.author/
      com.touchwidgetui.core.context.example.PageValueContext.cfg.json      {}
  ```

  or add it in the Web Console (`/system/console/configMgr`). The menu then has a **Page properties** tab with
  `${page:title}`, `${page:navTitle}`, `${page:description}`, `${page:name}`, `${page:path}`, `${page:language}`
  and `${page:lastModified}`.
- **Per site**: return `false` from `isActive` for sites that should not have it. Design tokens are active only
  for sites with a library chosen in the Configuration Browser.

## Where references are replaced

`ContextValueFilter` (a Sling request filter: `service.ranking=-2500`, pattern
`/content/.*|/bin/touch-widget-ui/config`) replaces references in:

- page and component HTML (`/content/**.html`), HTML-escaped;
- Sling Model exports (`/content/**.model.json`), JSON-escaped;
- the page editor's settings (`/bin/touch-widget-ui/config.json?path=`).

Plain JSON (`.json`, `.infinity.json`) is left alone, so dialogs load the references and not the values.
Responses are only buffered when some context is active for the content, and only replaced when they contain
`${`.

In Java code of your own, for example a Sling Model that needs the value itself:

```java
@OSGiService ValueContexts contexts;

String text = ContextReferences.replace(raw,
        contexts.lookups(resolver, page.getPath()),
        Function.identity());          // or ContextValueFilter::escapeHtml
```

## The HTTP API

All are `GET` with `Cache-Control: no-store`. `path` must start with `/content/` or `/conf/`.

```
/bin/touch-widget-ui/context.json
    {"contexts":[{"namespace":"design","title":"Design tokens","icon":"colorPalette","description":"..."}]}

/bin/touch-widget-ui/context.json?path=/content/mysite/en
    the same, each with "active": true|false for that content

/bin/touch-widget-ui/context.json?namespace=design&path=/content/mysite/en
    {"namespace":"design","title":"Design tokens","source":"Brand v2 · latest","empty":"",
     "items":[{"key":"token.forms.title.padding","reference":"${design:token.forms.title.padding}",
               "value":"16px","label":"forms.title.padding","type":"dimension","description":"","group":"forms"}]}
    404 for an unknown namespace

/bin/touch-widget-ui/context.json?path=/content/mysite/en&ref=${design:token.a}&ref=${page:title}
    {"values":{"${design:token.a}":"4px","${page:title}":"Home"}}      (references without a value are left out)
```

## In the browser (optional)

A server-side context needs nothing in the browser. A clientlib loaded in the page editor after
`touch-widget-ui` (for example category `cq.authoring.editor.hook`, with `dependencies="[touch-widget-ui]"`) can still change how a context is shown, or add a context that
exists only in the browser:

```js
// a different title or icon for a server context: only what differs
TouchWidgetUI.contextMenu.register({ id: "contact", title: "Support contact", icon: "headphones" });

// a browser-only context: list and resolve it yourself
TouchWidgetUI.contextMenu.register({
  id: "demo",
  title: "Demo values",
  icon: "brackets",
  load: (path) => Promise.resolve({
    source: "Built in", empty: "Nothing here",
    items: [{ insert: "${demo:hello}", label: "hello", value: "Hello!", group: "Greetings" }]
  }),
  resolve: (path, refs) => Promise.resolve({ "${demo:hello}": "Hello!" })
});
```

A browser-only context is shown in dialogs, but rendered pages keep the reference unless a server-side context
with the same namespace exists. Use it for prototypes and authoring aids. Use a `ValueContext` service for
anything that must reach visitors.

Other helpers: `TouchWidgetUI.references` (`pattern`, `reference(ns, key)`, `isReference`, `parse`, `replace`)
and `TouchWidgetUI.contexts` (`list`, `listing`, `resolve`, `clear`, the cached HTTP calls above).

## Opting fields in and out

- Every editable text field in a dialog (`.cq-dialog`) gets the menu.
- Other pages opt in with `data-twu-tokens="<content path>"` on a container. The settings console does this with
  its `/conf` path.
- `data-twu-tokens="off"` turns the menu off inside an element. `data-twu-values="off"` keeps the menu but does
  not lay values over the fields.
- `data-twu-tokens-replace` on a field's container makes an insert replace the whole value (fields that take one
  value, such as a colour).

## Testing a context

`ValueContextsTest` shows the patterns, with AEM Mocks (`AemContext`):

```java
ValueContexts contexts = new ValueContexts();
contexts.add(new ContactValueContext(fakeService), 0);

assertEquals("Call 0800 123",
        ContextReferences.replace("Call ${contact:phone}", contexts.lookups(resolver, "/content/mysite/en"), t -> t));

ContextListing listing = new ContactValueContext(fakeService).list(resolver, "/content/mysite/en");
assertEquals("${contact:phone}", ContextReferences.reference("contact", listing.items().get(0).key()));
```

On a running instance:

1. `curl -u admin:admin "http://localhost:4502/bin/touch-widget-ui/context.json?path=/content/mysite/en"` shows
   your context, with `"active": true`.
2. Add `${contact:phone}` to a component in a dialog, then open the page with `?wcmmode=disabled`. The number is
   in the HTML.
3. Open the dialog again. The field shows the number as a link; hovering it shows the reference.
