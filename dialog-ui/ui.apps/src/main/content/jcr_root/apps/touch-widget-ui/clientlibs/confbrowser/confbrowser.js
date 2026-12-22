/*
 * Configuration Browser > Properties: the "Touch X Widget - UI" section
 * (/apps/granite/configurations/content/edit).
 *
 * Fills the fields from GET /bin/touch-widget-ui/site.json?conf=<conf> (what the
 * configuration has now) and, when the page's form is saved, posts the
 * changed values to /bin/touch-widget-ui/site.json. The page leaves when it is saved, so the
 * request is sent with keepalive.
 */
(function (document, $) {
    "use strict";

    var SITE_URL = "/bin/touch-widget-ui/site.json";
    var CSRF_URL = "/libs/granite/csrf/token.json";
    var CONFIG_CONSOLE = "/apps/touch-widget-ui/content/config.html";

    var state = null; // what is stored: {dialogSettings}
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

    function current() {
        var dialog = el("twu-confbrowser-dialog");
        return {
            dialogSettings: !!(dialog && dialog.checked)
        };
    }

    function links(c, own) {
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
        add(CONFIG_CONSOLE + "?conf=" + encodeURIComponent(c), "brush",
            own ? "Edit this configuration's dialog settings" : "Create this configuration's dialog settings");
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
                var dialog = el("twu-confbrowser-dialog");
                if (dialog) {
                    dialog.checked = !!site.dialogSettings;
                }
                links(c, !!site.ownDialogSettings);
                state = current();
            })
            .catch(function (err) {
                box.querySelector("coral-fieldset-content, .coral-Form-fieldset") && box.insertAdjacentHTML("beforeend",
                    "<coral-alert variant='warning'><coral-alert-content>Touch X Widget - UI settings not available (" +
                    String(err.message).replace(/</g, "&lt;") + "). Is the core bundle installed?</coral-alert-content></coral-alert>");
                Array.prototype.forEach.call(box.querySelectorAll("coral-switch"), function (f) { f.disabled = true; });
            });
    }

    function save() {
        var c = conf();
        if (!state || !c) {
            return;
        }
        var now = current();
        if (now.dialogSettings === state.dialogSettings) {
            return;
        }
        var body = new URLSearchParams();
        body.append("_charset_", "utf-8");
        body.append("conf", c);
        body.append("dialogSettings", String(now.dialogSettings));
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
                ui.notify("Error", "Touch X Widget - UI settings not saved: " + err.message, "error");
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
