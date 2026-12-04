# touch-widget-ui

Renders AEM component dialogs (Granite UI / Coral 3) in the browser instead of on the server, and adds
a nicer dialog to the page editor:

- a "cards" theme: sectioned cards, the top-level tabs as a left-hand navigation list
- property search with breadcrumbs that lead back to each field
- resizable dialogs that remember their size per component
- a header that lays out Cancel/Done, the icons and the search box the same way in floating and fullscreen mode

It works for any component. The markup it builds is what Granite renders on the server, so the editor's
own dialog code (validation, submit, multifield, RTE, pickers, show/hide) runs unchanged.

Targets AEM 6.5 (Adobe Managed Services / on-prem). Java 11.

## Modules

| Module      | Artifact                     | What it is |
|-------------|------------------------------|------------|
| `frontend`  | `touch-widget-ui.frontend`   | TypeScript + Vite + Tailwind v4 source. Builds one file, `dist/touch-widget-ui.js` (JS and CSS together). |
| `core`      | `touch-widget-ui.core`       | OSGi bundle with the dialog resolver servlet (`.twu.json`). |
| `ui.apps`   | `touch-widget-ui.ui.apps`    | Content package: the clientlibs under `/apps/touch-widget-ui`. |
| `all`       | `touch-widget-ui.all`        | Container package with the two above. **This is what projects depend on.** |

```
frontend/src/
  index.ts            bundle entry: publishes window.TouchWidgetUI, injects the CSS, installs the hook and features
  core/               namespace + config, util, render Context, data loading, server fallback, clientlibs, pickers
  widgets/            one renderer per sling:resourceType (37), registered on import
  features/           search.ts, resize.ts, header.ts
  editor/hook.ts      jQuery transport that answers the editor's dialog request with client-rendered HTML
  styles/             index.css (Tailwind setup + tokens), cards.css (Coral overrides), search.css, resize.css
frontend/test/        vitest (jsdom): util, render conditions, data loading, editor hook, search, a full render of a real dialog
core/src/main/java/com/touchwidgetui/core/
  servlets/DialogModelServlet.java   GET <dialog>.twu.json<content>
  dialog/DialogResolver.java         writes the resolved dialog JSON
  dialog/DispatchingEvaluator.java   runs render conditions and datasources the way Granite does
```

## Build

Maven runs everything, including npm (Node is downloaded into `frontend/node`):

```
mvn clean install                         # build + test all modules, install to ~/.m2
mvn clean install -PautoInstallPackage    # ... and install the all package on localhost:4502
mvn clean install -DskipFrontendTests     # skip vitest
```

Frontend only:

```
cd frontend
npm install
npm test            # vitest
npm run typecheck   # tsc --noEmit
npm run build       # dist/touch-widget-ui.js
npm run dev         # rebuild on change
```

## Use it in an AEM project

Add the version and dependency to the root `pom.xml`:

```xml
<touch-widget-ui.version>1.0.0-SNAPSHOT</touch-widget-ui.version>
...
<dependency>
  <groupId>com.touchwidgetui</groupId>
  <artifactId>touch-widget-ui.all</artifactId>
  <type>zip</type>
  <version>${touch-widget-ui.version}</version>
</dependency>
```

and embed it in the project's `all/pom.xml` (plus the same dependency without the version):

```xml
<embedded>
  <groupId>com.touchwidgetui</groupId>
  <artifactId>touch-widget-ui.all</artifactId>
  <type>zip</type>
  <target>/apps/mysite-vendor-packages/application/install</target>
</embedded>
```

That's all. The `editor-hook` clientlib has category `cq.authoring.editor.hook`, so the page editor loads it,
and every component dialog opened with CONFIGURE is rendered client-side.

### What is and isn't bundled

`touch-widget-ui.js` contains all of this library's code and styles: the renderer, the widgets, the editor hook,
the features and the compiled theme. It does **not** contain jQuery, Coral UI or Granite UI. They are Adobe's
proprietary code and can't be redistributed. Every author instance already ships them, and the dialog markup has
to be upgraded by the editor's own copy of Coral. The page editor already loads them, so the clientlib only adds
`cq.ui.coral.common.tagfield`, which the editor doesn't load.

## Configuration

Set it before the bundle loads, e.g. in a project clientlib that is a dependency of `touch-widget-ui`:

```js
window.TouchWidgetUI = {
  config: { debug: true },
  editorConfig: { disabledResourceTypes: ["myproject/components/legacy/"] }
};
```

or afterwards, by changing `TouchWidgetUI.config` / `TouchWidgetUI.editorConfig`.

| `config`               | default    | |
|------------------------|------------|-|
| `resolver`             | `"server"` | `"server"`: load the dialog from `.twu.json` (falls back to `.infinity.json` when the servlet is missing). `"none"`: always `.infinity.json`. |
| `unresolvedConditions` | `"server"` | A render condition the browser can't decide: `"server"` renders the whole dialog on the server, `"render"` shows the field anyway. |
| `unsupported`          | `"server"` | A field with no renderer: `"server"` renders just that field on the server, `"skip"` leaves it out. |
| `cacheDialogs`         | `true`     | Keep dialog structures in memory for the editor session. |
| `theme`                | `"cards"`  | `"none"` keeps plain Coral styling. |
| `navTabs`              | `true`     | Top-level tabs as a left-hand navigation list. |
| `search`               | `true`     | Property search box. |
| `resizable`            | `true`     | Resize grip. |
| `injectStyles`         | `true`     | Add the bundled stylesheet to the page. Turn it off to ship your own. |
| `debug`                | `false`    | Log timings and fallbacks. |

| `editorConfig`          | default  | |
|-------------------------|----------|-|
| `enabledResourceTypes`  | `["*"]`  | Components rendered client-side. Each rule is an exact type (`a/b/c`), a prefix (`a/b/`) or `*`. |
| `disabledResourceTypes` | `[]`     | Same rule format. These always use the server-rendered dialog. |
| `fallbackToServer`      | `true`   | If client rendering fails, use the server-rendered dialog. |
| `enabled`               | `true`   | Turn the editor hook off entirely. |

Theme colours and sizes are CSS custom properties:

```css
.twu-theme-cards { --twu-accent: #0f62fe; --twu-dialog-width: 960px; }
```

## The dialog resolver (`.twu.json`)

Some parts of a dialog can only be decided on the server: render conditions (policies, privileges,
`${cqDesign...}` expressions), datasources (option lists built in Java), `granite:hide` expressions and
includes. The browser asks the core bundle for the dialog with all of that already resolved:

```
GET /mnt/override/apps/<component>/_cq_dialog.twu.json<content path>?resourceType=<type>
```

The servlet sets the request up the way `/libs/cq/gui/components/authoring/dialog` does for the HTML dialog.
It pushes the form values, sets the content path, and wraps the content in `WCMFilteringResourceWrapper`,
which provides `cqDesign` and handles `granite:hide`. Then it writes JSON shaped like `.infinity.json`:

- Nodes whose render condition fails are left out. Passed conditions are removed.
- Datasources are run and written as the field's `items`.
- Includes are replaced by their target, which keeps its real path in `twu:path`. Supported:
  `granite/ui/components/coral/foundation/include`, the older `granite/ui/components/foundation/include`,
  and the ACS Commons parameterised include (`acs-commons/granite/ui/components/include`, also accepted as
  `acs-commons/components/authoring/include`). For the ACS include, values from its `parameters` child fill
  `${{name}}`, `${{name:default}}` and typed `${{(Boolean)name:false}}` placeholders in the included tree.
  Field names starting with `./` move under its `namespace`, and nested includes stack namespaces and inherit
  parameters. The browser does the same when it has to load includes from `.infinity.json`.
- `cq:hideOnEdit` nodes are left out.

Anything it can't evaluate is left in place. The browser then falls back to the server: the whole dialog
for an unresolved condition, or just that field for a datasource.

## Extending

```js
TouchWidgetUI.register("myproject/components/form/colorswatch", async (node, ctx) => {
  const f = ctx.field(node);           // label, description, ids
  return f.wrap("<input" + TouchWidgetUI.util.attrs({
    type: "color", name: node.name, value: ctx.value(node), "class": f.fieldClass
  }) + ">");
});
```

Other entry points: `renderDialog({ dialogPath, contentPath, resourceType })`,
`renderDialogFromJson(dialogJson, contentJson, opts)`, `data.clearCache()`, and the `DialogSearch` and
`DialogResize` classes (`form.twuSearch` and `form.twuResize` on each dialog).

## Features

**`renderHidden`.** Set `renderHidden="{Boolean}true"` (or `"true"`) on any dialog node: a field, a container,
a tab, an accordion item, a fixed column, or an option of a select, radio group or button group. The node is
still rendered, so a field keeps its stored value and is submitted with the form, but it is never shown. It
gets the `hidden` attribute and the `twu-renderHidden` class, which the bundled CSS sets to `display: none !important`.
Property search skips it. When the first tab is hidden and no tab is marked active, the first visible tab opens.
Only the client renderer knows this property: a dialog that falls back to the server render shows these
nodes as usual.

**Property search.** Every word of the query must match a field's label, its property name (`./title`), its
description, or the labels and names inside a multifield's items. Matches appear on a **Search (n)** tab.
They are the real fields, moved there, so you can edit them in the list. Each result has a breadcrumb. Clicking
it puts the fields back, opens the tabs and accordion items on the way, scrolls to the field and outlines it.
Escape clears the search without closing the dialog.

**Resizable dialogs.** Drag the bottom-right grip, or focus it and use the arrow keys (Shift for 100px steps).
Double-click resets the size. The size is stored per component in `localStorage` (`touch-widget-ui.dialogSize`).
Fullscreen mode is unaffected.

**Header layout.** Cancel and Done size to their text and move between the footer (floating) and the header
(fullscreen). `features/header.ts` measures them and sets `--twu-footer-space` and `--twu-actions-space`, which the
theme uses to place the icons, centre the search box and cut the title off before it reaches them.

## Styling notes

Tailwind v4 is used without preflight, which would reset the whole page editor. Only its theme and utilities
are included, with the `twu` prefix (`twu:flex`). Rules that restyle Coral's own elements stay outside cascade
layers on purpose. Coral's CSS is unlayered and would win over anything layered. The design tokens in
`styles/index.css` are `@theme inline` aliases of the `--twu-*` properties, so overriding `--twu-accent` changes
the utilities too.

## Publishing

`groupId` `com.touchwidgetui` is a placeholder; change it to a domain you own before publishing. Set the
repository URLs as properties (or in the root `pom.xml`), with credentials for the server ids
`touch-widget-ui-releases` / `touch-widget-ui-snapshots` in `settings.xml`, then:

```
mvn clean deploy -Dtouch-widget-ui.releases.url=... -Dtouch-widget-ui.snapshots.url=...
```
