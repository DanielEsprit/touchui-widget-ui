# Design tokens

Versioned design token libraries for AEM sites: import and export in the [DTCG](https://tr.designtokens.org/format/)
format, diffs and comparison, a library and version per site, and `${design:token.path}` references that authors insert in
dialog fields and pages render as values.

**It needs [value contexts](../value-contexts/README.md)**, which does the inserting and the rendering. If design tokens is
installed first, its package waits and installs itself once value contexts is there. Install both on author and publish.
The [dialog UI](../dialog-ui/README.md) is optional; with it, dialog themes can use tokens too.

| Module | Artifact | What it is |
|--------|----------|------------|
| `core` | `touch-ui-plus.design-tokens.core` | OSGi bundle: DTCG parsing and diffs, the library store, site configuration, the value context `design`, the servlet |
| `frontend` | `touch-ui-plus.design-tokens.frontend` | The console (TypeScript + Vite) |
| `ui.apps` | `touch-ui-plus.design-tokens.ui.apps` | The console page under `/apps/touch-ui-plus/design-tokens`, the Tools entry and the Configuration Browser section |
| `all` | `touch-ui-plus.design-tokens.all` | Container package with the bundle and `ui.apps`. **This is what projects depend on**, next to `touch-ui-plus.value-contexts.all`. |

## Use it in an AEM project

Do the same for `touch-ui-plus.value-contexts.all`:

```xml
<!-- root pom.xml, dependencyManagement -->
<dependency>
  <groupId>com.touchuiplus</groupId>
  <artifactId>touch-ui-plus.design-tokens.all</artifactId>
  <type>zip</type>
  <version>1.0.0-SNAPSHOT</version>
</dependency>

<!-- all/pom.xml, <embeddeds> (plus the same dependency without the version) -->
<embedded>
  <groupId>com.touchuiplus</groupId>
  <artifactId>touch-ui-plus.design-tokens.all</artifactId>
  <type>zip</type>
  <target>/apps/mysite-vendor-packages/application/install</target>
</embedded>
```

## The console

**Tools > Touch UI + Plus > Design Tokens** (`/apps/touch-ui-plus/design-tokens/content/console.html`) manages the libraries. Each library has
numbered versions; each version is one DTCG document, stored at `/conf/touch-widget-ui/design-tokens/<library>/v<n>`
(property `tokens`, plus who created and last saved it).

- **Libraries**: create one empty or from a DTCG file (`.tokens.json`); edit its title and description; delete it.
- **Tokens**: the open version as a tree of groups and tokens, with a filter (name, value or type). A token shows
  its resolved value (aliases such as `{color.brand.primary}` followed, composite values such as
  `{"value": 16, "unit": "px"}` written as CSS), what is stored, and its reference, ready to copy. Every version is
  editable: add, change, rename and delete tokens, then **Save version**.
- **New version**: a copy of any version, or **by import**: choose a DTCG file, and the changes from the version it
  replaces (added, changed, removed, unchanged) are shown before it is created.
- **Compare**: any two versions of any libraries, token by token, filterable by kind and text.
- **Export** downloads a version as a DTCG file.

## Per site: the Configuration Browser

**Tools > General > Configuration Browser** > a configuration > **Properties**
(`/libs/granite/configurations/content/edit.html/conf/mysite`) has these fields under **Touch UI + Plus**:

| Field | Stored in `/conf/mysite/settings/twu-design-tokens` |
|-------|------------------------------------------------------|
| Design token library | `designTokenLibrary` |
| Design token version: **Latest** (follows new versions) or a fixed one | `designTokenVersion` |

Pages use the library of the configuration in their `cq:conf` (their own or an ancestor's). A site without a library has
no tokens: its references stay as written.

## Using tokens

Right-click a text field in a dialog > **Insert value from context** > **Design tokens**. The reference is stored:

```
${design:token.forms.title.padding}
```

While it is not being edited, the field shows the value, with a swatch for colours. Pages and `.model.json` contain the
value. See the [value contexts guide](../value-contexts/docs/value-contexts.md) for the syntax and transforms. Values are
cached per library version, and the cache is cleared when a library or a site configuration changes.

## The HTTP API

```
GET  /bin/twu-design-tokens/tokens.json                          the libraries and their versions
GET  /bin/twu-design-tokens/tokens.json?library=brand&version=v2 a version: DTCG document and resolved items (download=true: the file)
GET  /bin/twu-design-tokens/tokens.json?path=/content/...        the tokens a page uses (or ?conf=)
GET  /bin/twu-design-tokens/tokens.json?from=brand@v1&to=other   compare (a version name, or nothing for the latest)
POST /bin/twu-design-tokens/tokens.json  action=createLibrary|updateLibrary|createVersion|saveVersion|previewImport|deleteVersion|deleteLibrary
GET  /bin/twu-design-tokens/site.json[?conf=]                    the configurations, or one with the libraries
POST /bin/twu-design-tokens/site.json    conf, designTokenLibrary (the library's id), designTokenVersion
```

Reading needs read access to `/conf`; changing libraries or site configurations needs write access there.
