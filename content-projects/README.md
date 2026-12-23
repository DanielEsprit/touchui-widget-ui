# Content projects

Copy values out of component dialogs, collect them in projects while a feature grows, and apply them to other
components, pages and environments after a look at exactly what changes.

It works on AEM's standard dialogs and needs nothing else of Touch UI + Plus. Install it on author.

| Module | Artifact | What it is |
|--------|----------|------------|
| `core` | `touch-ui-plus.content-projects.core` | OSGi bundle: the projects, search, comparing and applying, the servlet |
| `frontend` | `touch-ui-plus.content-projects.frontend` | Copy mode and the page editor's panel, and the console (TypeScript + Vite) |
| `ui.apps` | `touch-ui-plus.content-projects.ui.apps` | The clientlibs and the console page under `/apps/touch-ui-plus/content-projects`, and the Tools entry |
| `all` | `touch-ui-plus.content-projects.all` | Container package with the bundle and `ui.apps`. **This is what projects depend on.** |

## Use it in an AEM project

```xml
<!-- root pom.xml, dependencyManagement -->
<dependency>
  <groupId>com.touchuiplus</groupId>
  <artifactId>touch-ui-plus.content-projects.all</artifactId>
  <type>zip</type>
  <version>1.0.0-SNAPSHOT</version>
</dependency>

<!-- all/pom.xml, <embeddeds> (plus the same dependency without the version) -->
<embedded>
  <groupId>com.touchuiplus</groupId>
  <artifactId>touch-ui-plus.content-projects.all</artifactId>
  <type>zip</type>
  <target>/apps/mysite-vendor-packages/application/install</target>
</embedded>
```

## Copying from a dialog

Open a component's dialog and choose the **copy icon** at the top right. The fields can now be selected instead of
edited; the tabs still work, so fields of several tabs can go together. **Select all with a value** takes every field
that is filled in. Then:

- **Copy** keeps the values in this browser (the last 10 copies, for every page of this site) and puts them on the system
  clipboard, for another site.
- **Add to project…** stores them in a content project. **New project…** in that list creates one on the spot. Adding a
  component a second time replaces the fields that were selected and keeps the others.

The values are what the dialog shows at that moment, also when it was not saved. An empty field is copied too: applying it
removes the property. A multifield is copied as a whole, with its items. Passwords, uploaded files (an image chosen from
Assets is copied) and disabled fields cannot be copied.

## Pasting into a dialog

The **paste icon** next to the copy icon opens the panel beside the dialog, with your copied values and all content projects. Before
anything changes you see the value **now** and **after**; of a multifield, each value that changes. What you paste is then filled in, not saved: look it over and choose **Done**, or **Undo** in the bar at the bottom.

The panel is attached to the right side of the dialog: it has its height, follows it when it is dragged, resized or made full
screen, and closes with it. The button in its header, or dragging it away by the header, **detaches** it as a window of
its own; the same button attaches it again. The browser remembers the choice.

- **Paste** next to a field, or next to one value of a multifield, then click the field of the dialog that gets it. The
  field with the same name is offered as a button. For a single value, the fields inside a multifield's items can be
  chosen too.
- **Paste all…** fills in the whole dialog, after a comparison in which each field can be unticked. It needs the same
  type of component, or a related one (as under **Apply…** below). Fields that do not fit are listed with the reason and left out.

### From the right-click menu

Right-click a field (or a multifield's label, or a field in one of its items) for:

- **Paste “…”**: the value that was copied last. It is greyed out, with the reason, when it does not fit.
- **Paste from content projects**: a list to search, with only the copied and project values that fit this field, those of
  the same field first.

Both replace what is in the field. In a multifield of single values, a right-click in an item replaces that item only. With
[value contexts](../value-contexts/README.md) installed these are in its menu, next to **Insert value from context**;
without it there is a menu of its own. Shift + right-click opens the browser's menu.

### What fits

A field only takes a value of the same structure. The others are greyed out; click one to see why.

| Field | Takes |
|-------|-------|
| Text | One text, up to its maximum length. Not rich text, dates or a list |
| Rich text | Text or rich text; scripts are removed |
| Number, date, colour | Such a value, a number also within the field's range |
| Select, radio, checkbox | One of its own values |
| Image | An asset that is on this server |
| Multifield of single values | A list whose values each fit |
| Multifield with several properties | Items whose properties all exist in this one's items and fit, nested multifields included. The name of the multifield may differ. What a copied item does not have stays empty |

Read-only and disabled fields and passwords are never filled in. Each field is read again after pasting; if it did not
accept the value, it gets its old one back and you are told.

## The panel in the page editor

The **Content projects** button in the editor's top bar, or the same action in a component's toolbar, opens a panel that
stays next to the page, and is attached to a dialog when one opens. Drag it by its header.

- Choose the copied values, one project or all of them, and search their properties, components and pages.
- **Copy a single value** with the button next to it, and paste it into any field.
- **Apply…** on a component compares its values with the selected component on the page. Untick what should stay as it
  is, then apply. The list shows what fits the selected component: the same type, a related one (a common supertype), or
  the component with the same name of another site. Untick **Only what fits this component** to see everything.

While a dialog is open the panel pastes into that dialog instead, as described above.

### From another site

Copy in a dialog on one AEM, then on the other open the panel and choose **Paste…** (or press Ctrl+V in the panel). A site
on `http` other than `localhost` may not read the clipboard by itself; a field to paste into is shown instead.

## Hints

A component that is in a project, or that a project was applied to, has a mark with the project's name in the page editor,
and so has each of its fields in the dialog, next to the label. A yellow one means the saved value is not the project's any
more. Choosing a hint opens the project in the panel.

## The console

**Tools > Touch UI + Plus > Content Projects** (`/apps/touch-ui-plus/content-projects/content/console.html`):

- The projects on the left; **All projects** searches everything at once.
- An open project by **Components** or by **Pages**, with every property and value, and whether the page still has it. The
  search goes over properties, values, components and pages.
- Edit the title and description, remove components or fields, or **Update from the page** to take its present values.
- **Deployments**: when it was applied, by whom, and to which pages, with a backup of what was replaced, to **roll back**.

### Deploying

**Deploy…** compares a project (or one component) with the pages it should go to:

1. **From / To**: the page or site the values came from, and the one to apply them to. `/content/site-a/en` to
   `/content/site-b/en` looks for each component at the same place below the other path. The target of a single component can
   be changed in the list. The same path on both sides compares with the pages where they are.
2. Every property is shown as it is now and as it would be. Untick what should not be applied.
3. **Apply**. All of it is saved, or nothing when something fails. Nothing is published.

Options: change links below *From* to *To* in the values; add components that are missing, when the page and their container
exist; save a version of every page first, so the change can be undone in the page's timeline.

### Rolling back

Every deployment of a project, from the console or the page editor's panel, first keeps the values it replaces, in the same
save: without a backup nothing is deployed. In the project's **Deployments**:

- **Backup** shows each value before the deployment and as it was deployed.
- **Roll back…** compares the pages as they are now with the backup. Untick what should stay. A value that somebody changed
  again after the deployment is marked and not ticked.

Values get back exactly what they were: their type, multifields with everything in their items, and properties that were not
set are removed again. A component that the deployment added is removed from the page. All of it is saved, or nothing;
nothing is published.

A roll back is listed as a deployment and has a backup too, so it can be rolled back as well. A project keeps its last 100
deployments; with an older one its backup is deleted, and so are all of them with the project. Backups stay on their server:
they are not in an exported project, and importing over a project keeps them. Not backed up are deployments from
before this feature, and copied values that are applied to a component without being in a project.

### To another environment

**Copy** the project in the console, and choose **Paste** (or press Ctrl+V) in the console of the other environment. You see
what is in it before it is added. A site on `http` other than `localhost` may not read the clipboard by itself; a field to
paste into is shown instead. Or use a file: **Export** the project (`<id>.content-project.json`) and **Import** it there.

Then **Deploy…** there: the comparison is with that environment's pages. Environments do not call each other, so no
passwords are stored. A project that is there already gets the new content (its history stays), or both are kept. Deployments and backups are not copied.

## Permissions and storage

Projects are stored under `/content/touch-ui-plus/content-projects` (a hidden folder), because AEM's `content-authors` may
write under `/content`. Give or take rights on that folder to decide who can change projects. Everything runs with the
rights of the person who does it: nobody can read or change a page here that they cannot in the page editor.

Values are only applied to components on pages, experience fragments and templates (`/content`, and
`/conf/<site>/settings/wcm`). The component's type and what the repository manages (`jcr:uuid`, `jcr:created`, access
rights, live copy status) are never copied. A property that exists keeps its type where the value allows it.

Applying writes to the component like a package or a script does. It does not stop at **live copies**: a component that
inherits from a blueprint gets the values, and the next rollout may replace them. Cancel its inheritance first.

## The HTTP API

```
GET  /bin/twu-content-projects/projects.json                       the projects
GET  /bin/twu-content-projects/projects.json?project=id            one project (download=true: the file to import)
GET  /bin/twu-content-projects/projects.json?project=id&deployment=id   the backup of a deployment, compared with the pages
GET  /bin/twu-content-projects/projects.json?entries=true&q=words  search all components (&project=id, &type=a component type that should fit; &others=true: the rest after them)
GET  /bin/twu-content-projects/projects.json?page=/content/...     which components of a page are in projects
POST /bin/twu-content-projects/projects.json  action=create|update|delete|add|remove|refresh|import|preview|apply|rollback
```

The parameters are described in `ContentProjectsServlet`. Send large projects as `multipart/form-data`: AEM limits plain
forms to 200 KB.
