# touch-widget-ui

Four products for AEM's page editor, in one repository. Each has its own version, package and README, and installs
without the others, except where the table says so.

| Product | What it gives you | Needs | Install on | Package |
|---------|-------------------|-------|------------|---------|
| [Dialog UI](dialog-ui/README.md) | Component dialogs loaded as JSON and rendered in the browser, the new dialog design, and the theme editor for it | nothing | author | `touch-ui-plus.dialog-ui.all` |
| [Value contexts](value-contexts/README.md) | "Insert value from context" in dialog fields, values and transforms rendered into pages, and an API to add your own | nothing | author **and publish** | `touch-ui-plus.value-contexts.all` |
| [Design tokens](design-tokens/README.md) | Versioned token libraries, chosen per site, inserted as `${design:token.path}` | **value contexts** | author **and publish** | `touch-ui-plus.design-tokens.all` |
| [Content projects](content-projects/README.md) | Copy values from dialogs, collect them in projects, compare them with other pages, sites and environments and apply them there | nothing | author | `touch-ui-plus.content-projects.all` |

`touch-ui-plus.all-in-one` is one package with all four. Install either that or the separate packages, not both.

Targets AEM 6.5 (Adobe Managed Services / on-prem). Java 11.

## How they fit together

```
 dialog-ui  - - optional - ->  value-contexts  <------ needs ------  design-tokens
                               (the API)                             (one context: "design")
```

- **Value contexts** works on AEM's standard dialogs. The dialog UI is not needed.
- **Design tokens** is a value context like any you would write. AEM holds its package back until value contexts is
  installed, then installs it by itself, so the order does not matter.
- **Dialog UI** uses value contexts when it is there: theme colours and sizes can then hold references such as
  `${design:token.color.brand}`. Without it, a setting that holds a reference uses its default.
- **Content projects** works on AEM's standard dialogs and stands on its own.

## Build and install

```
mvn clean install                                          # build and test everything (add -T 3 to build in parallel)
mvn clean install -PautoInstallPackage                     # ... and install the four packages on localhost:4502
mvn clean install -PautoInstallPackage -pl :touch-ui-plus.dialog-ui.all -am      # one product: also :touch-ui-plus.value-contexts.all, :touch-ui-plus.design-tokens.all, :touch-ui-plus.content-projects.all
mvn clean install -DskipFrontendTests                      # skip vitest
```

Node is downloaded by Maven. `autoInstallPackage` does not install `touch-ui-plus.all-in-one`.

## Layout

```
parent/           Maven settings every product inherits: plugin and dependency versions, the install profile
shared/           code used by more than one product, compiled into each (nothing to install)
  java/           JSON reading and writing, site configuration lookup
  frontend/       the reference syntax, value helpers, the frame of the Tools consoles (side panel, header)
dialog-ui/        core, frontend, ui.apps, all
value-contexts/   core, frontend, ui.apps, all, sample (a context and a transform to copy), docs
design-tokens/    core, frontend, ui.apps, all
content-projects/ core, frontend, ui.apps, all
all-in-one/       the four together in one package
```

A product never imports another product's internals. The one link between bundles is the exported package
`com.touchuiplus.contexts`, which design tokens imports.

### In AEM

Everything the products run from is under one folder, with a subfolder for each:

```
/apps/touch-ui-plus/
  dialog-ui/        content/console  (Dialog Designs console), clientlibs
  design-tokens/    content/console  (Design Tokens console), clientlibs
  value-contexts/   clientlibs
  content-projects/ content/console  (Content Projects console), clientlibs
```

Each package owns only its own subfolder, so products can be installed, updated and removed separately. Outside it are only
the overlays, which have to be where AEM looks for them (`/apps/cq/core/content/nav/tools`, `/apps/granite/configurations`),
and the `/apps/touch-ui-plus*-packages` folders AEM installs the embedded packages and bundles from. Earlier versions used
`/apps/touch-widget-ui`, `/apps/twu-design-tokens` and `/apps/twu-value-contexts`; installing a product removes its old one.

## Coming from the single package

The project used to be one package, `touch-widget-ui.all` (`groupId` `com.touchwidgetui`), with everything in it. It is
now separate products named `touch-ui-plus`. The Maven, package and Java names changed, and the folders under `/apps`. The
`/bin/...` and `/conf/...` paths, clientlib categories and CSS classes keep their names, so saved settings and content
keep working.

1. **Uninstall the old package first** in the Package Manager. It overlaid more of the Configuration Browser and had the
   tokens console under `/apps/touch-widget-ui`; those nodes would stay behind.
2. Install the products you want, or `touch-ui-plus.all-in-one`. `touch-ui-plus.dialog-ui.all` has the dialog
   UI only. A project that still embeds `com.touchwidgetui:touch-widget-ui.all` keeps getting the old package from the
   Maven repository until its dependency is changed.
3. Content needs no change: references in pages, token libraries (`/conf/touch-widget-ui/design-tokens`) and dialog
   settings are read where they are. A site's token library is read from its old place until the configuration is saved
   again, then it moves to `/conf/<site>/settings/twu-design-tokens`.
4. Rename these in your own code and configuration:

| Before | Now |
|--------|-----|
| dependency and embed `com.touchwidgetui:touch-widget-ui.all` | `com.touchuiplus:touch-ui-plus.dialog-ui.all` (dialog UI only), or `com.touchuiplus:touch-ui-plus.all-in-one` |
| Java packages `com.touchwidgetui.*` (also in OSGi configuration and logger names) | `com.touchuiplus.*` |
| `com.touchwidgetui.core.context.*` | `com.touchuiplus.contexts.*` |
| dependency `touch-widget-ui.core` (for the API) | `touch-ui-plus.value-contexts.core` |
| OSGi configuration `com.touchwidgetui.core.context.example.PageValueContext` | `com.touchuiplus.contexts.example.PageValueContext` |
| `TouchWidgetUI.contextMenu.register(...)` | `ValueContexts.register(...)` |
| `TouchWidgetUI.contextMenu`, `.references`, `.contexts` | `ValueContexts.menu`, `.references`, `.contexts` |
| clientlib category `touch-widget-ui` (as a dependency, for contexts) | `twu-value-contexts` |
| `/bin/touch-widget-ui/context.json` | `/bin/twu-value-contexts/context.json` |
| `/bin/touch-widget-ui/design-tokens.json` | `/bin/twu-design-tokens/tokens.json` |
| `/bin/touch-widget-ui/site.json` (token library and version) | `/bin/twu-design-tokens/site.json` |
| `/apps/touch-widget-ui/content/config.html` | `/apps/touch-ui-plus/dialog-ui/content/console.html` |
| `/apps/touch-widget-ui/content/design-tokens.html` | `/apps/touch-ui-plus/design-tokens/content/console.html` |

The dialog UI's global and per-site settings are now named dialog designs:
[how to carry settings over](dialog-ui/README.md#settings-from-earlier-versions).
`/bin/touch-widget-ui/config.json?path=` now returns references as they are stored; the browser resolves them.

## Publishing

`groupId` `com.touchuiplus` is a placeholder; change it to a domain you own before publishing. Set the
repository URLs as properties (or in the root `pom.xml`), with credentials for the server ids
`touch-ui-plus-releases` / `touch-ui-plus-snapshots` in `settings.xml`, then:

```
mvn clean deploy -Dtouch-ui-plus.releases.url=... -Dtouch-ui-plus.snapshots.url=...
```
