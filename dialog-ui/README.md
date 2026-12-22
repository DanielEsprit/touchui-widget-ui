# Dialog UI (touch-widget-ui)

Renders AEM component dialogs (Granite UI / Coral 3) in the browser instead of on the server, and gives them a nicer
design:

- dialogs are loaded as JSON and rendered on the client, with a fallback to the server
- a "cards" theme: sectioned cards, the top-level tabs as a left-hand navigation list
- property search with breadcrumbs that lead back to each field
- resizable dialogs that remember their size per component
- a header that lays out Cancel/Done, the icons and the search box the same way in floating and fullscreen mode
- named dialog designs under **Tools > Touch UI + Plus > Dialog Designs**, chosen per site: colours and spacing, the features, an on/off switch, and which
  components (by resource type or component group) get the new dialog, with a live preview

It works for any component. The markup it builds is what Granite renders on the server, so the editor's own dialog code
(validation, submit, multifield, RTE, pickers, show/hide) runs unchanged.

It needs no other product. With [value contexts](../value-contexts/README.md) installed, theme colours and sizes can also
hold references. Install it on author; publish does not need it.

## Modules

| Module      | Artifact                     | What it is |
|-------------|------------------------------|------------|
| `frontend`  | `touch-ui-plus.dialog-ui.frontend`   | TypeScript + Vite + Tailwind v4. Builds `dist/touch-widget-ui.js` (the library, JS and CSS together) and `dist/touch-widget-ui-config.js` (the theme editor). |
| `core`      | `touch-ui-plus.dialog-ui.core`       | OSGi bundle: the dialog resolver servlet (`.twu.json`) and the settings servlet (`/bin/touch-widget-ui/*`). |
| `ui.apps`   | `touch-ui-plus.dialog-ui.ui.apps`    | The clientlibs and console page under `/apps/touch-ui-plus/dialog-ui`, the Tools entry and the Configuration Browser section. |
| `all`       | `touch-ui-plus.dialog-ui.all`        | Container package with the two above. **This is what projects depend on.** |

```
frontend/src/
  index.ts               publishes window.TouchWidgetUI, injects the CSS, installs the hook and features
  core/                  config, render context, data loading, server fallback, clientlibs, settings
  core/valuecontexts.ts  the optional link to value contexts
  widgets/               one renderer per sling:resourceType (37), registered on import
  features/              search.ts, resize.ts, header.ts
  editor/hook.ts         answers the editor's dialog request with client-rendered HTML
  config/                the theme editor and the preview's sample dialog
  styles/                index.css (Tailwind setup), cards.css (Coral overrides), search.css, resize.css
core/src/main/java/com/touchuiplus/core/
  dialog/                writes the resolved dialog JSON; runs render conditions and datasources the way Granite does
  settings/              the dialog designs (validation, storage), which site uses which, the component index
  servlets/              DialogModelServlet, SettingsServlet
```

Frontend only: `cd frontend`, then `npm install`, `npm test`, `npm run typecheck`, `npm run build`, `npm run dev` (the
library) or `npm run dev:config` (the theme editor).

## Use it in an AEM project

```xml
<!-- root pom.xml, dependencyManagement -->
<dependency>
  <groupId>com.touchuiplus</groupId>
  <artifactId>touch-ui-plus.dialog-ui.all</artifactId>
  <type>zip</type>
  <version>1.0.0-SNAPSHOT</version>
</dependency>

<!-- all/pom.xml, <embeddeds> (plus the same dependency without the version) -->
<embedded>
  <groupId>com.touchuiplus</groupId>
  <artifactId>touch-ui-plus.dialog-ui.all</artifactId>
  <type>zip</type>
  <target>/apps/mysite-vendor-packages/application/install</target>
</embedded>
```

That's all. The `editor-hook` clientlib has category `cq.authoring.editor.hook`, so the page editor loads it, and every
component dialog opened with CONFIGURE is rendered client-side.

### What is and isn't bundled

`touch-widget-ui.js` contains all of this library's code and styles: the renderer, the widgets, the editor hook,
the features and the compiled theme. It does **not** contain jQuery, Coral UI or Granite UI. They are Adobe's
proprietary code and can't be redistributed. Every author instance already ships them, and the dialog markup has
to be upgraded by the editor's own copy of Coral. The page editor already loads them, so the clientlib only adds
`cq.ui.coral.common.tagfield`, which the editor doesn't load.

## Dialog designs (Tools > Touch UI + Plus > Dialog Designs)

A dialog design is a named set of the settings below. `/apps/touch-ui-plus/dialog-ui/content/console.html` starts blank; **New
dialog design** asks for a name and opens the design. The side panel lists every design, with how many sites use it, as the
Design Tokens console lists its libraries; the open one is next to it, with **Save**, **Rename**, **Reset to defaults** and
**Delete** in its header. A design can be renamed at any time, and deleted while no site uses it.

Designs are stored at `/conf/touch-widget-ui/dialog-designs/<id>`; the id is made from the first name and stays when the
design is renamed.

### Choosing a site's design

**Tools > General > Configuration Browser** > a configuration > **Properties** > **Touch UI + Plus** > **Dialog design**.
The choice is stored as `dialogDesign` in `<conf>/settings/touch-widget-ui`. A page (through `cq:conf` on it or an ancestor)
gets the first of these that is set:

1. its configuration's design
2. that of a configuration above it (`/conf/mysite` for `/conf/mysite/en`)
3. that of the `global` configuration (`/conf/global`): choose one there to set a default for every site
4. the built-in design

### References in a design

A design is shared, so a reference such as `${design:token.color.brand}` can have another value in each site. **Preview
values from** at the top of the editor says whose values the fields and the preview show, and which can be inserted. It is
only there with value contexts installed, and is not stored.

### Settings from earlier versions

Global settings (`/conf/touch-widget-ui/settings`) and a site's own (`<conf>/settings/touch-widget-ui/dialog`) are not read
any more. The properties are the same: to keep them, copy the node to `/conf/touch-widget-ui/dialog-designs/<id>`
(lower-case letters, digits, `-` and `_`), give it a `jcr:title`, and choose it for the site.

### Settings

| Section           | Settings |
|-------------------|----------|
| General           | **Use Touch UI + Plus dialogs** (the on/off switch; off means AEM's standard dialogs everywhere), tabs as a side navigation, property search, resizable dialogs |
| Colours and spacing | accordions: **Whole dialog**, **Top section**, **Sidebar**, **Cards** and **Multifields** (see below) |
| Components        | include and exclude rules, each by resource type (exact, or a prefix ending in `/`) and by component group |

### Colours and spacing per section

**Whole dialog** holds the defaults: the nine theme colours (accent, text, labels, secondary text, dialog
background, cards, card border, dividers, field border) and the sizes (dialog width and height, tab list widths,
card padding, space between cards, minimum field width, corner radii).

Each section has the same nine colours and its own spacing. A value left empty follows the whole dialog (a
multifield follows the cards first); the empty field shows the value it follows.

| Section     | Is                                                  | Spacing |
|-------------|-----------------------------------------------------|---------|
| Top section | the title bar with search, help, Cancel and Done    | top/bottom and side padding, space between buttons, button corner radius |
| Sidebar     | the tab list (on top when side navigation is off)   | top/bottom and side padding, space between tabs, tab corner radius |
| Cards       | the panels of fields, and the area behind them      | card padding (top/bottom, sides), space between cards and fields, card and field corner radius |
| Multifields | the items of every multifield                       | item padding (top/bottom, left), space between items, item and field corner radius |

They are stored as `<section><Setting>`, e.g. `headerCard`, `sidebarPaddingY`, `multifieldAccent`. A section's
colours are re-declared on that part of the dialog (`--twu-card` on the header bar, for example), so everything
inside it follows them.

In the preview:

- **hover** a part to see an outline with its name;
- **right-click** it to open that section's settings on the left (they flash);
- **click a field** on the left to see what it changes: the preview pulses once, without covering anything:

  | Setting                    | Pulses |
  |----------------------------|--------|
  | a width                    | bars on the left and right of the element |
  | a height                   | bars above and below it |
  | a corner radius            | its four corners, in its own radius |
  | padding                    | the padding itself (top and bottom, sides, or left, as the setting) |
  | space between              | the gaps between the items |
  | a colour                   | a ring around the elements painted with it (the Done button for the top section's accent, the selected tab for the sidebar's); a divider colour marks the divider edge, a multifield accent the item bars |

  Something that is only on another tab (a multifield, say) brings that tab up first.

### Components

Component groups come from the `componentGroup` of the components under `/apps`. With no include rule every
component is included; an exclude rule always wins. The console lists each component with the dialog it will get.

The right half is a **live preview**: the dialog is rendered by the same bundle the page editor uses, and every
change shows immediately. It shows a sample dialog, or the real dialog of any component picked from the list.
Nothing is stored until **Save**; **Reset to defaults** deletes the design's stored settings. Only values that differ
from the defaults are stored.

The page editor loads its site's design once, when it opens (`GET /bin/touch-widget-ui/config.json?path=<page>`; the server
turns group rules into resource types). A dialog opened before they have arrived waits for them. Authors need
read access to `/conf/touch-widget-ui`; saving needs write access there. Without read access, or without the core
bundle, the built-in defaults apply.

The settings servlet:

```
GET  /bin/touch-widget-ui/designs.json                 {"designs": [{id, title, modified, modifiedBy, usedBy: [{path, title}]}]}
POST /bin/touch-widget-ui/designs.json                 action=create, title | action=rename, design, title | action=delete, design
GET  /bin/touch-widget-ui/config.json?design=brand     {"design": {...}, "settings": {...stored values}, "editor": {"enabledResourceTypes": [...], "disabledResourceTypes": [...]}}
POST /bin/touch-widget-ui/config.json?design=brand     one form parameter per setting (empty: back to the default); reset=true deletes all
GET  /bin/touch-widget-ui/config.json?path=/content/.. the settings a page uses (no "design": the built-in one)
GET  /bin/touch-widget-ui/site.json[?conf=/conf/x]     the configurations and the design each has chosen; for one, also the designs to choose from
POST /bin/touch-widget-ui/site.json                    conf, dialogDesign (empty: none of its own)
GET  /bin/touch-widget-ui/components.json              {"components": [{resourceType, title, group, hasDialog}], "groups": [...]}
```

Colours must be hex, `rgb()`/`rgba()` or `hsl()`/`hsla()`, and sizes whole pixels from 0 to 4000, or a whole value
context reference (`${design:token.color.brand.primary}`). Anything else is rejected, because the values end up in a
stylesheet. A reference is stored and served as it is; the browser asks value contexts for its value, both in the page
editor and in the preview. Without value contexts, or when the reference has no value, the setting's default applies.

## Configuration in code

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
| `settingsUrl`          | `"/bin/touch-widget-ui/config.json"` | Where the central settings are loaded from. `""` keeps everything in code. Once loaded they replace `editorConfig`, `navTabs`, `search`, `resizable` and the theme. |
| `preloadedClientlibs`  | editor + base categories | Categories a dialog's `extraClientlibs`, and their dependencies, never load again. |
| `debug`                | `false`    | Log timings and fallbacks. |

| `editorConfig`          | default  | |
|-------------------------|----------|-|
| `enabledResourceTypes`  | `["*"]`  | Components rendered client-side. Each rule is an exact type (`a/b/c`), a prefix (`a/b/`) or `*`. |
| `disabledResourceTypes` | `[]`     | Same rule format. These always use the server-rendered dialog. |
| `fallbackToServer`      | `true`   | If client rendering fails, use the server-rendered dialog. |
| `enabled`               | `true`   | Turn the editor hook off entirely. |

Theme colours and sizes are CSS custom properties (the settings console writes them into
`<style id="touch-widget-ui-theme">`):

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
- A `fieldDescription` child node (a rich tooltip, see below) is written in a normalised form: aliases are
  resolved, `imageSrc` and `ctaHref` are added, and it is marked `"twu:tooltip": true`.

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

Other entry points: `settings` (`load`, `apply`, `current`, `applyTheme`, `themeCss`, `withDefaults`, `editorRules`, `defaults`),
`renderDialog({ dialogPath, contentPath, resourceType })`,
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

**Rich tooltips.** Every field tooltip is shown as a card. A plain `fieldDescription` property gives a card with
just its text, sized to fit, and it opens and closes the same way as a rich one. Make `fieldDescription` a child node of the field instead and the tooltip becomes a card with a
title, a description, an image and a call to action (in that order):

```xml
<title
    jcr:primaryType="nt:unstructured"
    sling:resourceType="granite/ui/components/coral/foundation/form/textfield"
    fieldLabel="Title"
    name="./jcr:title">
    <fieldDescription
        jcr:primaryType="nt:unstructured"
        title="Page title"
        description="Shown as the H1 of the page.&#xa;Keep it under 60 characters."
        image="/content/dam/site/help/title.png"
        imageAlt="Where the title appears"
        ctaLabel="Read the style guide"
        ctaLink="/content/site/en/style-guide"
        ctaTarget="_blank"
        placement="left"/>
</title>
```

| Property | Also accepted | Notes |
| --- | --- | --- |
| `title` | `jcr:title` | Bold heading of the card |
| `description` | `text`, `jcr:description` | Plain text, line breaks kept |
| `image` | `fileReference` | Shown under the description. A DAM asset uses its `cq5dam.web.1280.1280.jpeg` rendition when it has one; any other path or URL is used as given |
| `imageAlt` | | Alt text of the image |
| `ctaLabel` | `ctaText` | The button is shown only with both a label and a link |
| `ctaLink` | `ctaHref` | A page path (`/content/...`, not DAM) gets `.html`; `javascript:` and `data:` links are dropped |
| `ctaTarget` | | `_blank` opens a new tab (with `rel="noopener noreferrer"`) |
| `placement` | | `left` (default), `right`, `top`, `bottom` |

Texts go through the Granite i18n dictionary like any other dialog text. The dialog JSON (`.twu.json`) carries
the node in the shape the table shows, and the browser normalises a node read from `.infinity.json` the same way,
so other front ends can rely on it:

```json
"fieldDescription": {
  "title": "Page title",
  "description": "Shown as the H1 of the page.
Keep it under 60 characters.",
  "image": "/content/dam/site/help/title.png",
  "imageSrc": "/content/dam/site/help/title.png/_jcr_content/renditions/cq5dam.web.1280.1280.jpeg",
  "imageAlt": "Where the title appears",
  "ctaLabel": "Read the style guide",
  "ctaLink": "/content/site/en/style-guide",
  "ctaHref": "/content/site/en/style-guide.html",
  "ctaTarget": "_blank",
  "placement": "left",
  "twu:tooltip": true
}
```

The card opens after the info icon has been hovered for half a second (`OPEN_DELAY`, so passing over it does
nothing) or at once when it is focused. It stays open while the pointer is over it, so the
link can be clicked. Clicking the icon (or Enter or Space on it) pins the card open. Escape or a click elsewhere closes it,
and Escape closes only the card, not the dialog. While open, the card is moved to `<body>` and positioned
absolutely above the dialog, so the dialog's panels never clip it. It goes back beside its icon when it closes.
It is styled by `styles/tooltip.css` and follows the theme
colours. Property search matches its title and text. `TouchWidgetUI.fieldHelp(node)` returns a field's help
(text, rich object or `null`), and `TouchWidgetUI.richTooltipContent(tip)` returns the card markup.
The server-rendered dialog (fallback, or with touch-widget-ui switched off) only knows the property, so a field
with the node shows no tooltip there.

**Option tooltips.** The options of a select (`form/select`) or an autocomplete (`form/autocomplete`) take the same
help: a `fieldDescription` child node, or a plain `fieldDescription` property, on the item under `items`:

```xml
<items jcr:primaryType="nt:unstructured">
    <hero jcr:primaryType="nt:unstructured" text="Hero" value="hero">
        <fieldDescription
            jcr:primaryType="nt:unstructured"
            title="Hero layout"
            description="Full-width image with the title on top."
            image="/content/dam/site/help/hero.png"
            ctaLabel="See an example"
            ctaLink="/content/site/en/examples/hero"/>
    </hero>
    <plain jcr:primaryType="nt:unstructured" text="Plain" value="plain"
        fieldDescription="Text only, no image."/>
</items>
```

The node is exported like a field's (same properties, same JSON under the item). In the open list, options with
help get a small info mark. Hovering one for half a second, or moving to it with the arrow keys, shows its card
beside the list. Moving to the next option switches the card at once, and the card closes with the list. The
cards are rendered hidden next to the field (`.twu-OptionHelp`), and the field points at them with
`data-twu-option-help`. Options from a datasource are rendered on the server and have no option tooltips.

**Rich list items.** An option of a select or an autocomplete can show more than its text: give the item an
image, a description or a badge and it is shown as a small card in the list.

```xml
<items jcr:primaryType="nt:unstructured">
    <hero jcr:primaryType="nt:unstructured"
        text="Hero"
        value="hero"
        description="Full-width image with the title on top"
        image="/content/dam/site/layouts/hero.png"
        imageAlt="Hero layout"
        badge="Popular"/>
</items>
```

| Property | Notes |
| --- | --- |
| `text` | The option's title, as before |
| `description` (or `subtitle`) | A second, smaller line |
| `image` | A DAM asset uses its `cq5dam.thumbnail.140.100.png` rendition (written to the JSON as `imageSrc`); any other path or URL is used as given |
| `imageAlt` | Alt text of the image |
| `badge` | A short label on the right, such as "New" |

Lists that contain rich options are at least 340px wide. In a select's button, the chosen option keeps only its image
and text. An autocomplete still puts the option's value in its input. Rich options combine with option tooltips
(`fieldDescription` on the item). Options from a datasource are rendered on the server and stay plain text.

**Property search.** A search icon sits in the dialog header, left of the help icon. Click it (or focus it and press
Enter) and a search box opens beside it. Every word of the query must match a field's label, its property name
(`./title`), its description, or the labels and names inside a multifield's items. Matches appear on a **Search (n)** tab.
They are the real fields, moved there, so you can edit them in the list. Each result has a breadcrumb. Clicking
it puts the fields back, opens the tabs and accordion items on the way, scrolls to the field and outlines it.
Escape clears the search, a second Escape folds the box back to its icon, and neither closes the dialog. An empty box also folds back when you click elsewhere.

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
