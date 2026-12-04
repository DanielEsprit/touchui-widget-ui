/*
 * Resizable dialogs
 *
 * Adds a grip to the bottom-right corner of every floating dialog touch-widget-ui renders.
 * Drag it to resize the dialog; the top-left corner stays where it is. Double-click the grip to
 * go back to the default size. With the grip focused, the arrow keys resize in 20px steps
 * (Shift: 100px).
 *
 * The size is remembered per component (resource type) in localStorage, so the dialog reopens
 * at the size the author last chose.
 *
 * The size is applied through CSS custom properties that only the cards theme's floating-dialog
 * rule reads (--twu-dialog-width/-height, --twu-dialog-dx/-dy), so fullscreen mode is unaffected.
 *
 * Turn it off with TouchWidgetUI.config.resizable = false.
 */
import { config, warn } from "../core/namespace";
import { util } from "../core/util";
import { onDialogForms } from "../core/coral";

export const MIN_WIDTH = 560;
export const MIN_HEIGHT = 400;
/** keep this much of the viewport free around the dialog */
const EDGE = 16;
export const STORAGE_KEY = "touch-widget-ui.dialogSize";

interface Size {
    width: number;
    height: number;
}

function readSizes(): Record<string, Size> {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") || {};
    } catch (e) {
        return {};
    }
}

function writeSize(key: string, size: Size | null): void {
    try {
        const sizes = readSizes();
        if (size) {
            sizes[key] = size;
        } else {
            delete sizes[key];
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sizes));
    } catch (e) {
        // storage full or blocked: resizing still works for this dialog
    }
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

const KEY_MOVES: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

export class DialogResize {
    readonly form: HTMLFormElement;
    readonly dialog: HTMLElement;
    readonly key: string;
    handle!: HTMLElement;
    width: number | null = null;
    height: number | null = null;
    private dx = 0;
    private dy = 0;
    private dragRect: DOMRect | null = null;
    private dragDx = 0;
    private dragDy = 0;

    constructor(form: HTMLFormElement) {
        this.form = form;
        this.dialog = (form.closest("coral-dialog") as HTMLElement) || form;
        const rt = form.querySelector<HTMLInputElement>("input[name='./sling:resourceType']");
        this.key = (rt && rt.value) || form.getAttribute("action") || "default";
        this.buildHandle();
        const saved = readSizes()[this.key];
        if (saved && saved.width && saved.height) {
            this.apply(saved.width, saved.height);
        }
    }

    private buildHandle(): void {
        const handle = document.createElement("div");
        handle.className = "twu-ResizeHandle";
        handle.tabIndex = 0;
        handle.setAttribute("role", "button");
        handle.setAttribute("aria-label", util.t("Resize dialog (drag, or use the arrow keys; double-click to reset)"));
        handle.title = util.t("Drag to resize. Double-click to reset.");
        this.form.appendChild(handle);
        this.handle = handle;

        handle.addEventListener("pointerdown", (e) => this.start(e));
        handle.addEventListener("dblclick", (e) => {
            e.preventDefault();
            this.reset();
        });
        handle.addEventListener("keydown", (e) => {
            const move = KEY_MOVES[e.key];
            if (!move) {
                return;
            }
            const step = e.shiftKey ? 100 : 20;
            e.preventDefault();
            e.stopPropagation();
            const rect = this.form.getBoundingClientRect();
            this.resizeTo(rect, rect.width + move[0] * step, rect.height + move[1] * step);
            this.save();
        });
    }

    /** Set the size; nothing else moves, the centring wrapper is compensated by dx/dy. */
    apply(width: number, height: number): Size {
        const maxW = window.innerWidth - 2 * EDGE;
        const maxH = window.innerHeight - 2 * EDGE;
        const w = Math.round(clamp(width, Math.min(MIN_WIDTH, maxW), maxW));
        const h = Math.round(clamp(height, Math.min(MIN_HEIGHT, maxH), maxH));
        const style = this.form.style;
        style.setProperty("--twu-dialog-width", w + "px");
        style.setProperty("--twu-dialog-height", h + "px");
        style.setProperty("--twu-dialog-gutter", 2 * EDGE + "px");
        this.width = w;
        this.height = h;
        return { width: w, height: h };
    }

    /**
     * Resize from a starting rect, keeping its top-left corner in place. The wrapper centres the
     * dialog, so growing by d moves the top-left by -d/2: shift it back by d/2.
     */
    resizeTo(rect: DOMRect, width: number, height: number): void {
        // don't let the right/bottom edge run off the screen
        const size = this.apply(
            Math.min(width, window.innerWidth - EDGE - rect.left),
            Math.min(height, window.innerHeight - EDGE - rect.top));
        const fromDrag = rect === this.dragRect;
        this.dx = (fromDrag ? this.dragDx : this.dx) + (size.width - rect.width) / 2;
        this.dy = (fromDrag ? this.dragDy : this.dy) + (size.height - rect.height) / 2;
        this.form.style.setProperty("--twu-dialog-dx", Math.round(this.dx) + "px");
        this.form.style.setProperty("--twu-dialog-dy", Math.round(this.dy) + "px");
    }

    private start(e: PointerEvent): void {
        if (e.button !== 0 || !this.dialog.classList.contains("cq-dialog-floating")) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        const rect = this.dragRect = this.form.getBoundingClientRect();
        this.dragDx = this.dx;
        this.dragDy = this.dy;
        const startX = e.clientX;
        const startY = e.clientY;
        const handle = this.handle;
        handle.setPointerCapture(e.pointerId);
        this.dialog.classList.add("twu-is-resizing");

        const move = (ev: PointerEvent) => {
            this.resizeTo(rect, rect.width + ev.clientX - startX, rect.height + ev.clientY - startY);
        };
        const end = (ev: PointerEvent) => {
            handle.removeEventListener("pointermove", move);
            handle.removeEventListener("pointerup", end);
            handle.removeEventListener("pointercancel", end);
            try {
                handle.releasePointerCapture(ev.pointerId);
            } catch (ignore) {
                // already released
            }
            this.dialog.classList.remove("twu-is-resizing");
            this.dragRect = null;
            this.save();
            // let Coral/RTE re-measure anything that depends on the dialog size
            window.dispatchEvent(new Event("resize"));
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", end);
        handle.addEventListener("pointercancel", end);
    }

    save(): void {
        if (this.width && this.height) {
            writeSize(this.key, { width: this.width, height: this.height });
        }
    }

    /** Back to the theme's default size and the centred position. */
    reset(): void {
        ["--twu-dialog-width", "--twu-dialog-height", "--twu-dialog-gutter", "--twu-dialog-dx", "--twu-dialog-dy"]
            .forEach((name) => this.form.style.removeProperty(name));
        this.dx = this.dy = 0;
        this.width = this.height = null;
        writeSize(this.key, null);
        window.dispatchEvent(new Event("resize"));
    }
}

export function attachResize(form: HTMLFormElement): void {
    if (!config.resizable || !form || form.hasAttribute("data-twu-resize")) {
        return;
    }
    form.setAttribute("data-twu-resize", "");
    try {
        (form as any).twuResize = new DialogResize(form);
    } catch (e) {
        warn("resize could not start", e);
    }
}

export function installResize(): void {
    onDialogForms("data-twu-resize", attachResize);
}
