/*
 * Configuration Browser > Properties: the dialog design in the "Touch UI + Plus" section
 * (/apps/granite/configurations/content/edit).
 *
 * Fills the field from GET /bin/touch-widget-ui/site.json?conf=<conf> (the designs, and what
 * the configuration has now) and, when the page's form is saved, posts a changed
 * choice to /bin/touch-widget-ui/site.json. The page leaves when it is saved, so the
 * request is sent with keepalive.
 */
(function (document, $) {
    "use strict";

    var SITE_URL = "/bin/touch-widget-ui/site.json";
    var CSRF_URL = "/libs/granite/csrf/token.json";
    var CONFIG_CONSOLE = "/apps/touch-ui-plus/dialog-ui/content/console.html";

    var state = null; // the design that is stored ("": none)
    var designs = [];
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

    /* The design is passed in: a coral-select doesn't know the value of items that were just added. */
    function links(c, design) {
        var box = document.querySelector("#twu-confbrowser .twu-confbrowser-links");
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
        if (designs.some(function (d) { return d.id === design; })) {
            add(CONFIG_CONSOLE + "?design=" + encodeURIComponent(design) + "&conf=" + encodeURIComponent(c), "edit", "Edit this design");
        }
        add(CONFIG_CONSOLE, "brush", "Manage dialog designs");
    }

    function init() {
        var box = el("twu-confbrowser");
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
                var select = el("twu-confbrowser-design");
                var stored = site.dialogDesign || "";
                designs = site.designs || [];
                var items = [{ value: "", text: "Default" }].concat(designs.map(function (d) {
                    return { value: d.id, text: d.title };
                }));
                if (stored && !designs.some(function (d) { return d.id === stored; })) {
                    items.push({ value: stored, text: stored + " (missing)" });
                }
                select.items.clear();
                items.forEach(function (item) {
                    select.items.add({ value: item.value, content: { textContent: item.text }, selected: item.value === stored });
                });
                select.value = stored;
                links(c, stored);
                state = stored;
                select.addEventListener("change", function () { links(c, select.value || ""); });
            })
            .catch(function (err) {
                box.insertAdjacentHTML("beforeend",
                    "<coral-alert variant='warning'><coral-alert-content>Dialog designs not available (" +
                    String(err.message).replace(/</g, "&lt;") + "). Is the core bundle installed?</coral-alert-content></coral-alert>");
                Array.prototype.forEach.call(box.querySelectorAll("coral-select"), function (f) { f.disabled = true; });
            });
    }

    function save() {
        var c = conf();
        if (state === null || !c) {
            return;
        }
        var now = el("twu-confbrowser-design").value || "";
        if (now === state) {
            return;
        }
        var body = new URLSearchParams();
        body.append("_charset_", "utf-8");
        body.append("conf", c);
        body.append("dialogDesign", now);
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
                ui.notify("Error", "Dialog design not saved: " + err.message, "error");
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
