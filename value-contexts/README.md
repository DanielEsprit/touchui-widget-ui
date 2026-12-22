# Value contexts

Authors insert values from a *context* in dialog fields (page properties, design tokens, or anything you supply), and the
values appear when the page renders. What is stored is a reference, with optional transforms:

```
${page:title}
${page:lastModified|date:d MMM yyyy}            6 Dec 2026 (in the page's language)
${page:jcr:description|default:No description|truncate:80}
```

It needs no other product and works on AEM's standard dialogs as well as the [dialog UI](../dialog-ui/README.md)'s.
[Design tokens](../design-tokens/README.md) is built on it.

**Install it on author and publish.** Author has the menu; publish replaces the references in the pages visitors get. On an
instance without it, pages show the raw `${...}`.

| Module | Artifact | What it is |
|--------|----------|------------|
| `core` | `touch-ui-plus.value-contexts.core` | OSGi bundle: the API (`com.touchuiplus.contexts`), the registry, the request filter, the servlet, the built-in transforms |
| `frontend` | `touch-ui-plus.value-contexts.frontend` | The menu, the picker and the values shown over fields; publishes `window.ValueContexts` |
| `ui.apps` | `touch-ui-plus.value-contexts.ui.apps` | The clientlibs under `/apps/touch-ui-plus/value-contexts` |
| `all` | `touch-ui-plus.value-contexts.all` | Container package with the bundle and `ui.apps`. **This is what projects depend on.** |
| `sample` | not installed | A context and a transform with their test, to copy |

## Use it in an AEM project

```xml
<!-- root pom.xml, dependencyManagement -->
<dependency>
  <groupId>com.touchuiplus</groupId>
  <artifactId>touch-ui-plus.value-contexts.all</artifactId>
  <type>zip</type>
  <version>1.0.0-SNAPSHOT</version>
</dependency>

<!-- all/pom.xml, <embeddeds> (plus the same dependency without the version) -->
<embedded>
  <groupId>com.touchuiplus</groupId>
  <artifactId>touch-ui-plus.value-contexts.all</artifactId>
  <type>zip</type>
  <target>/apps/mysite-vendor-packages/application/install</target>
</embedded>
```

## Add your own values

1. Add the API to your core bundle's `pom.xml`:

   ```xml
   <dependency>
     <groupId>com.touchuiplus</groupId>
     <artifactId>touch-ui-plus.value-contexts.core</artifactId>
     <version>1.0.0-SNAPSHOT</version>
     <scope>provided</scope>
   </dependency>
   ```

2. Copy [`ContactValueContext`](sample/src/main/java/com/example/values/ContactValueContext.java) (a context) or
   [`SlugTransform`](sample/src/main/java/com/example/values/SlugTransform.java) (a transform), and
   [their test](sample/src/test/java/com/example/values/SampleTest.java).
3. Deploy your bundle. The context is a new tab in the menu. There is nothing to change in this project.

The full guide, with the contract, caching, the HTTP and browser APIs and testing:
[docs/value-contexts.md](docs/value-contexts.md). The layers, drawn: [docs/value-contexts-layers.pdf](docs/value-contexts-layers.pdf).

## Performance

Replacing up to 100 references adds under 1 ms to a request, and 1,000 add about 3 ms (local author instance).

[![Median time added per request, for HTML and JSON, by number of references](docs/performance/added-time.svg)](docs/performance.md)

The figures, how they were measured, and a sample page with 100 references to try:
[docs/performance.md](docs/performance.md).

## Page properties

The bundle includes one context, `page`, which offers the page's properties and every field of its Page Properties dialog.
It is off until it has an OSGi configuration (an empty one is enough) for
`com.touchuiplus.contexts.example.PageValueContext`.
