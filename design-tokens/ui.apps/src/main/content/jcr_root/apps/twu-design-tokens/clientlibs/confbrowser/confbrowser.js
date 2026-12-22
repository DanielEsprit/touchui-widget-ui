/*
 * Configuration Browser > Properties: the "Design tokens" section
 * (/apps/granite/configurations/content/edit).
 *
 * Fills the fields from GET /bin/twu-design-tokens/site.json?conf=<conf> (the libraries and their
 * versions, and what the configuration has now) and, when the page's form is saved, posts the
 * changed values to /bin/twu-design-tokens/site.json. The page leaves when it is saved, so the
 * request is sent with keepalive.
 */
(function (document, $) {
    "use strict";

    var SITE_URL = "/bin/twu-design-tokens/site.json";
    var CSRF_URL = "/libs/granite/csrf/token.json";
    var TOKENS_CONSOLE = "/apps/twu-design-tokens/content/console.html";

    var state = null; // what is stored: {library, version}
    var libraries = [];
    var token = "";

    function conf() {
        var m = /\.html(\/conf\/[^?#]*)/.exec(window.location.pathname);
        return m ? decodeURIComponent(m[1]).replace(/\/+$/, "") : null;
    }

    function el(id) {
        return document.getElementById(id);
    }

    function refreshToken() {
        return fetch(CSRF_URL, { credentials: "same-origin" })
            .then(function (r) { return r.json(); })
            .then(function (t) { token = t.token || ""; }, function () { token = ""; });
    }

    function setItems(select, items, value) {
        select.items.clear();
        items.forEach(function (item) {
            select.items.add({ value: item.value, content: { textContent: item.text }, selected: item.value === value });
        });
        select.value = value;
    }

    function versionItems(libraryId) {
        var items = [{ value: "latest", text: "Latest" }];
        var lib = libraries.filter(function (l) { return l.id === libraryId; })[0];
        if (lib) {
            lib.versions.slice().reverse().forEach(function (v) {
                items.push({ value: v.name, text: v.name + (v.title ? " · " + v.title : "") + (v.name === lib.latest ? " (latest now)" : "") });
            });
        }
        return items;
    }

    function current() {
        return {
            library: el("twu-tokens-confbrowser-library").value || "",
            version: el("twu-tokens-confbrowser-version").value || "latest"
        };
    }

    /* The library is passed in: a coral-select doesn't know the value of items that were just added. Returns the version shown. */
    function updateVersions(library, keep) {
        var version = el("twu-tokens-confbrowser-version");
        var items = versionItems(library);
        var wanted = keep && items.some(function (i) { return i.value === keep; }) ? keep : "latest";
        setItems(version, items, wanted);
        version.disabled = !library;
        return wanted;
    }

    function links() {
        var box = document.querySelector("#twu-tokens-confbrowser .twu-confbrowser-links");
        if (!box) {
            return;
        }
        box.innerHTML = "";
        var add = function (href, icon, text) {
            var a = document.createElement("a", { is: "coral-anchorbutton" });
            a.setAttribute("is", "coral-anchorbutton");
            a.setAttribute("variant", "quiet");
            a.setAttribute("icon", icon);
            a.setAttribute("target", "_blank");
            a.href = href;
            a.textContent = text;
            box.appendChild(a);
        };
        add(TOKENS_CONSOLE, "colorPalette", "Manage design token libraries");
    }

    function init() {
        var box = el("twu-tokens-confbrowser");
        var c = conf();
        if (!box || box.hasAttribute("data-twu-ready")) {
            return;
        }
        box.setAttribute("data-twu-ready", "");
        if (!c) {
            box.hidden = true;
            return;
        }
        refreshToken();
        fetch(SITE_URL + "?conf=" + encodeURIComponent(c), { credentials: "same-origin", headers: { Accept: "application/json" } })
            .then(function (r) {
                if (!r.ok) {
                    throw new Error("HTTP " + r.status);
                }
                return r.json();
            })
            .then(function (site) {
                libraries = site.libraries || [];
                var library = el("twu-tokens-confbrowser-library");
                var items = [{ value: "", text: "None" }].concat(libraries.map(function (l) {
                    return { value: l.id, text: (l.title || l.id) + " (" + l.id + ")" };
                }));
                var stored = site.designTokenLibrary || "";
                if (stored && !libraries.some(function (l) { return l.id === stored; })) {
                    items.push({ value: stored, text: stored + " (missing)" });
                }
                setItems(library, items, stored);
                var version = updateVersions(stored, site.designTokenVersion || "latest");
                links();
                state = { library: stored, version: version };
                library.addEventListener("change", function () { updateVersions(library.value || "", null); });
            })
            .catch(function (err) {
                box.querySelector("coral-fieldset-content, .coral-Form-fieldset") && box.insertAdjacentHTML("beforeend",
                    "<coral-alert variant='warning'><coral-alert-content>Design tokens not available (" +
                    String(err.message).replace(/</g, "&lt;") + "). Are the twu-design-tokens and twu-value-contexts bundles active?</coral-alert-content></coral-alert>");
                Array.prototype.forEach.call(box.querySelectorAll("coral-select"), function (f) { f.disabled = true; });
            });
    }

    function save() {
        var c = conf();
        if (!state || !c) {
            return;
        }
        var now = current();
        if (now.library === state.library && now.version === state.version) {
            return;
        }
        var body = new URLSearchParams();
        body.append("_charset_", "utf-8");
        body.append("conf", c);
        body.append("designTokenLibrary", now.library);
        body.append("designTokenVersion", now.library ? now.version : "");
        state = now;
        fetch(SITE_URL, {
            method: "POST",
            credentials: "same-origin",
            keepalive: true,
            headers: { "CSRF-Token": token, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
            body: body.toString()
        }).then(function (r) {
            if (!r.ok) {
                throw new Error("HTTP " + r.status);
            }
        }).catch(function (err) {
            var ui = $(window).adaptTo("foundation-ui");
            if (ui) {
                ui.notify("Error", "Design tokens not saved: " + err.message, "error");
            }
        });
    }

    $(document).on("foundation-contentloaded", init);
    $(init);
    // before the page's own submit (it may leave the page as soon as its request is done)
    document.addEventListener("submit", function (e) {
        if (e.target && e.target.id === "edit-configuration-properties-form") {
            save();
        }
    }, true);
    // keep the CSRF token fresh: it expires after a few minutes
    window.setInterval(refreshToken, 4 * 60 * 1000);
}(document, Granite.$));
