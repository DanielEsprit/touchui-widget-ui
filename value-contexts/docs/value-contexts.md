# Value contexts: your own values in dialog fields

Authors can insert a value from a *context* into any text field of a dialog: right-click the field >
**Insert value from context** (or Ctrl/Cmd + Shift + Space). What is stored is a **reference**:

```
${namespace:key}          ${design:token.forms.title.padding}     ${page:title}
${namespace:key|transform:argument|transform}      ${page:lastModified|date:d MMM yyyy}
```

When the page is rendered, the server replaces each reference with its value. Design tokens are one
context (namespace `design`). The set of contexts is open: any OSGi service that implements
`com.touchuiplus.contexts.ValueContext` adds a tab to the menu and its values to rendered pages.
You do not touch the menu, the filter or the servlet. A value can be **formatted or transformed** on the way out
(a date's format, upper case, a default for an empty value...), with transforms that are just as open: any OSGi
service that implements `ValueTransform` adds one.

The layers are drawn in [value-contexts-layers.pdf](value-contexts-layers.pdf).

```
 Dialog field ──right-click──> Insert menu (contextmenu.ts)
     │                              │  GET /bin/twu-value-contexts/context.json[?path=]                     which contexts
     │                              │  GET /bin/twu-value-contexts/context.json?namespace=<ns>&path=<page>   what one offers
     │  saves ${ns:key|transforms}  ▼
     │                         ContextServlet ──> ValueContexts (registry) ──> your ValueContext.list()
     ▼
 /content/... (the reference is stored)
     │
     │  GET /content/....html | .model.json
     ▼
 ContextValueFilter ──> ValueContexts.references() ──> your ValueContext.lookup().value(key)
     │                                                └─> each ValueTransform of the chain, in order
     ▼
 HTML / JSON with the value (escaped for HTML or JSON)
```

## The reference syntax

| Part | Rule | Examples |
|------|------|----------|
| namespace | a lowercase letter, then up to 63 lowercase letters, digits, `-` or `_` | `design`, `page`, `product-info`, `dam_meta` |
| key | at least one character, none of them whitespace, `{`, `}`, `$` or `|` | `title`, `token.color.brand.primary`, `sku/1234`, `jcr:title` |
| transforms (optional) | `|name` or `|name:argument`, any number, run left to right | `|upper`, `|date:d MMM yyyy`, `|default:Untitled|truncate:40` |
| transform name | a lowercase letter, then letters, digits, `-` or `_` | `date`, `truncate`, `toSlug` |
| argument | everything after the first `:` up to the next `|` or `}`: spaces and `:` included, no `{`, `}`, `$` or `|` | `d MMM yyyy, HH:mm`, ` – ` |

The pattern, in Java (`ContextReferences.REFERENCE`) and in the browser (`ValueContexts.references.pattern`).
Group 1 is the namespace, group 2 the key, group 3 the transforms:

```
\$\{([a-z][a-z0-9_-]{0,63}):([^{}$\s|]+)((?:\|[a-z][a-zA-Z0-9_-]{0,63}(?::[^{}$|]*)?)*)\}
```

A reference with no value (unknown namespace, unknown key, a context that returns `null`, an unknown transform or
one that cannot apply) stays in the output as written. Dialogs show it in red, so authors can see it. A value that
is empty shows as a grey **empty** placeholder in dialogs.

## Transforms: formatting a value

```
${page:lastModified|date:d MMM yyyy}                     6 Dec 2026
${page:lastModified|date:full}                           Sunday, December 6, 2026   (in the page's language)
${page:jcr:description|default:No description|truncate:80}
${page:subtitle|prefix: – }                              " – Our story", or nothing when there is no subtitle
${design:token.color.brand.primary|upper}                #1D4ED8
```

Transforms run **on the server**, in order: in rendered pages, in the values dialogs show over fields, and in
the picker's preview. So all three always agree. Each transform gets the value so far and the content's
**locale** (the language of the page the content is on, English for `/conf`).

### Built-in transforms

| Transform | Argument | Does |
|-----------|----------|------|
| `date` | `short`, `medium` (default), `long`, `full`, `iso`, `iso-datetime`, or a [`DateTimeFormatter` pattern](https://docs.oracle.com/javase/8/docs/api/java/time/format/DateTimeFormatter.html#patterns) (`d MMM yyyy`, `dd/MM/yyyy HH:mm`, `EEEE`) | Formats an ISO-8601 date or date-time (with or without an offset) or epoch milliseconds, in the page's language. An empty value stays empty. A value that is not a date, or a time pattern on a date without a time, cannot apply. |
| `upper`, `lower` | | Letter case, in the page's language. |
| `capitalize` | | The first letter upper case. |
| `trim` | | Spaces around the value removed. |
| `default` | text | The text when the value is empty (or only spaces). |
| `truncate` | a number | At most that many characters, ending in `…` when cut. |
| `prefix`, `suffix` | text | Text before / after the value, only when the value is not empty. |

### In the picker

Choosing a **date** (an item of type `date`) opens the **format** step: every format, shown as this value
formatted for this page (`6 Dec 2026`, `December 6, 2026`, `06/12/2026`...), plus a field for a pattern of your
own. Any other value goes in directly; its **ƒx** button (or Shift + Enter) opens the same step without the
dates. There, the server's transforms are chips (**Upper case**, **Default…**), the chain can be edited as text
(`|date:d MMM yyyy|upper`), and the bottom shows the reference that will be inserted and its value.

Clicking a value link in a field opens the picker at that value. When the reference has transforms, choosing it
again opens the step with its chain, to change the format.

### In the field

A field shows each reference as its value, a chip, and keeps it that way while the text is edited: click beside a
chip and type. A chip is one unit: the arrow keys step over it, Backspace and Delete remove it, and copying it
copies the reference. A reference typed or pasted in becomes a chip at once. The field itself always holds the
`${...}` text, and gets the usual `input` and `change` events (`editor.ts`).

The rich text fields of a dialog work the same way (`richtext.ts`). There the reference stays in the content as text,
inside a `<twu-token>` that draws the value over it. The wrapper is for display only: it is taken off wherever AEM's
editor reads the content (saving, the source view, undo steps, its commands, copy and cut), so only `${...}` is stored.
Two cases show the reference as text: one that is split by formatting (half of it bold), and editing text directly on the
page, outside a dialog. A reference in a link's address is left alone.

### Writing a transform

One class, like a context. It works in every namespace and shows up in the picker:

```java
@Component(service = ValueTransform.class)
public class SlugTransform implements ValueTransform {
    @Override public String name()        { return "slug"; }              // ${page:title|slug}
    @Override public String title()       { return "Slug"; }              // the chip
    @Override public String argument()    { return ""; }                  // what the argument is, "" for none
    @Override public String description() { return "lower-case-with-dashes"; }

    @Override
    public String apply(String value, String argument, TransformContext context) {
        // value: never null, may be empty; argument: null when there is none
        // context.locale(): the page's language; context.path(): the content
        return value.trim().toLowerCase(context.locale()).replaceAll("[^\\p{L}\\p{N}]+", "-");
        // return null when it cannot apply: the reference then stays as written
    }
}
```

A service with the name of a built-in transform replaces it (between services, the higher `service.ranking`
wins). Exceptions are logged and treated as "cannot apply".

**Escaping.** An argument written in a dialog (`|default:<none>`) reaches the filter escaped the way the page
escaped it (`&lt;none&gt;` in HTML, `\u003Cnone\u003E` in JSON). The filter decodes it before the transforms run,
and escapes the result once.

## Writing a context: the pattern

One class in your project's core bundle, with `com.touchuiplus:touch-ui-plus.value-contexts.core` as a `provided` dependency. Copy
the [sample](../sample) (a small context, a transform and their test, built with this project) or
`com.touchuiplus.contexts.example.PageValueContext` (a full one), or start from this outline:

```java
package com.mysite.core.context;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import com.touchuiplus.contexts.ContextItem;
import com.touchuiplus.contexts.ContextListing;
import com.touchuiplus.contexts.ValueContext;
import com.touchuiplus.contexts.ValueLookup;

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
                        .type("text")               // "color" shows a swatch, "date" offers formats (optional)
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
      com.touchuiplus.contexts.example.PageValueContext.cfg.json      {}
  ```

  or add it in the Web Console (`/system/console/configMgr`). The menu then has a **Page properties** tab: see
  [The example: page properties](#the-example-page-properties).
- **Per site**: return `false` from `isActive` for sites that should not have it. Design tokens are active only
  for sites with a library chosen in the Configuration Browser.

## The example: page properties

`PageValueContext` (namespace `page`) is the pattern to copy, and useful as it is. Its keys come from two places:

| Group | Keys | Where from |
|-------|------|------------|
| **Page** | `title`, `navTitle`, `description`, `name`, `path`, `language`, `lastModified` (a date) | computed from the page, with fallbacks (`navTitle` falls back to the title) |
| one per tab of the page's dialog: **Basic**, **Advanced**, **Images**... | the property each field saves: `jcr:title`, `pageTitle`, `subtitle`, `onTime`, `cq:tags`, `cq:featuredimage/alt`... | **the page's own Page Properties dialog**, read programmatically |

The dialog is read for the menu only:

1. The page component is the page's `jcr:content` `sling:resourceType` (for example `mysite/components/page`).
2. Its dialog is read as the Sling Resource Merger serves it, `/mnt/override/apps/mysite/components/page/cq:dialog`,
   so fields from the super types (`core/wcm/components/page/v3/page`, the foundation page) and your overlays are
   all there. Then the `cq:dialog` of each type in the `sling:resourceSuperType` chain is read as well. This covers
   what the merger leaves out, and everything where there is no merger, such as in tests.
3. Every field with a `name` of `./...` becomes a key (`./jcr:title` → `${page:jcr:title}`). Its label is the
   field's `fieldLabel`, its group is its tab's title, and its type comes from the field: a date picker gives
   `date` (so the picker offers formats), and the others give `boolean`, `number`, `path`, `tags`, `choice` or
   `text`.
4. Includes (`granite/ui/components/coral/foundation/include`, and tabs that point at their fields with `path`)
   are followed. Hidden fields, file uploads, `@TypeHint`-style names and data sources are skipped.

Add a field to your page component's dialog and it is in the menu, with no code.

When the page is rendered, any property path under the page's `jcr:content` is read with the request's resolver.
The dialog is not needed then, so visitors who cannot read `/apps` still get the values. A property the page does
not have is an **empty value**, so `|default:...` and `|prefix:...` work for optional fields. Dates are ISO-8601
(format them with `|date`). Multiple values are joined with `, `. Keys may not start with `/` or contain `.` or
`..` segments.

## Where references are replaced

`ContextValueFilter` (a Sling request filter: `service.ranking=-2500`, pattern `/content/.*`) replaces references in:

- page and component HTML (`/content/**.html`), HTML-escaped;
- Sling Model exports (`/content/**.model.json`), JSON-escaped.

Plain JSON (`.json`, `.infinity.json`) is left alone, so dialogs load the references and not the values.
Responses are only buffered when some context is active for the content, and only replaced when they contain
`${`. What that costs: [performance.md](performance.md).

In Java code of your own, for example a Sling Model that needs the value itself:

```java
@OSGiService ValueContexts contexts;

String text = contexts.references(resolver, page.getPath())   // every context and transform, the page's locale
        .replace(raw, Function.identity());                       // or ContextValueFilter::escapeHtml

String one = contexts.references(resolver, page.getPath()).value("${page:onTime|date:long}");   // null: no value
```

## The HTTP API

All are `GET` with `Cache-Control: no-store`. `path` must start with `/content/` or `/conf/`.

```
/bin/twu-value-contexts/context.json
    {"contexts":[{"namespace":"design","title":"Design tokens","icon":"colorPalette","description":"..."}],
     "transforms":[{"name":"date","title":"Date format","argument":"pattern","description":"..."}, ...]}

/bin/twu-value-contexts/context.json?path=/content/mysite/en
    the same, each with "active": true|false for that content

/bin/twu-value-contexts/context.json?namespace=design&path=/content/mysite/en
    {"namespace":"design","title":"Design tokens","source":"Brand v2 · latest","empty":"",
     "items":[{"key":"token.forms.title.padding","reference":"${design:token.forms.title.padding}",
               "value":"16px","label":"forms.title.padding","type":"dimension","description":"","group":"forms"}]}
    404 for an unknown namespace

/bin/twu-value-contexts/context.json?path=/content/mysite/en&ref=${design:token.a}&ref=${page:lastModified|date:d MMM yyyy}
    {"values":{"${design:token.a}":"4px","${page:lastModified|date:d MMM yyyy}":"6 Dec 2026"}}
    (references without a value, or whose transforms cannot apply, are left out; URL-encode each ref)
```

## In the browser (optional)

A server-side context needs nothing in the browser. A clientlib loaded in the page editor after
`twu-value-contexts` (for example category `cq.authoring.editor.hook`, with `dependencies="[twu-value-contexts]"`) can still change how a context is shown, or add a context that
exists only in the browser:

```js
// a different title or icon for a server context: only what differs
ValueContexts.register({ id: "contact", title: "Support contact", icon: "headphones" });

// a browser-only context: list and resolve it yourself
ValueContexts.register({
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
with the same namespace exists. Its `resolve` gets references as written, transforms included: apply them
yourself, or leave such references out (they then show as missing). Use it for prototypes and authoring aids. Use a `ValueContext` service for
anything that must reach visitors.

Other helpers: `ValueContexts.references` (`pattern`, `reference(ns, key, transforms?)`, `isReference`, `parse`,
`base`, `parseTransforms`, `transformText`, `isTransformChain`, `replace`) and `ValueContexts.contexts` (`list`,
`transforms`, `listing`, `resolve`, `clear`, the cached HTTP calls above).

### Adding items to the right-click menu

Before the menu opens, the event `twu-context-menu` is sent from the element that was clicked, in any field of a dialog. A
listener can add items, which come after **Insert value from context**. In a field without text (a select, an image) the
menu only opens when there are such items. [Content projects](../../content-projects/README.md) adds pasting this way.

```js
document.addEventListener("twu-context-menu", (e) => {
    e.detail.items.push({
        icon: "paste",                      // a Coral icon
        title: "Paste my value",
        disabled: "",                       // why it cannot be used now, if so
        run: (x, y) => { /* e.target is the element that was clicked */ }
    });
});
```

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
        contexts.references(resolver, "/content/mysite/en").replace("Call ${contact:phone}", null));
assertEquals("0800 123", contexts.references(resolver, "/content/mysite/en").value("${contact:phone|trim}"));

// a transform on its own
ReferenceResolver refs = new ReferenceResolver(ns -> values::get, new ValueTransforms(),
        () -> new TransformContext(Locale.GERMAN, null));
assertEquals("6. Dezember 2026", refs.value("${x:when|date:d. MMMM yyyy}"));

ContextListing listing = new ContactValueContext(fakeService).list(resolver, "/content/mysite/en");
assertEquals("${contact:phone}", ContextReferences.reference("contact", listing.items().get(0).key()));
```

On a running instance:

1. `curl -u admin:admin "http://localhost:4502/bin/twu-value-contexts/context.json?path=/content/mysite/en"` shows
   your context, with `"active": true`.
2. Add `${contact:phone}` to a component in a dialog, then open the page with `?wcmmode=disabled`. The number is
   in the HTML.
3. Open the dialog again. The field shows the number as a link; hovering it shows the reference.
