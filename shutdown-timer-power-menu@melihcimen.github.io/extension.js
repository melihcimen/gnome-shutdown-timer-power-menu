// Shutdown Timer in Power menu
// Puts a power-off timer slider under "Log Out…" in the quick settings power
// menu and hides the separate Shutdown Timer tile.
// Backend: Shutdown Timer extension (ShutdownTimer@deminder) via its D-Bus API,
// so scheduling and its on-screen messages stay identical.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const ST_UUID = 'ShutdownTimer@deminder';
const ST_SCHEMA = 'org.gnome.shell.extensions.shutdowntimer-deminder';
const ST_PATH = '/org/gnome/Shell/Extensions/ShutdownTimer';
const ST_IFACE = 'org.gnome.shell.Extensions.ShutdownTimer';
const STEP_MIN = 5;
const KEY_DEBOUNCE_MS = 700;

export default class ShutdownTimerMenuExtension extends Extension {
    enable() {
        this._settings = this._loadTimerSettings();
        const systemItem = Main.panel.statusArea.quickSettings?._system?._systemItem;
        if (!this._settings || !systemItem?.menu) {
            console.warn(`[${this.uuid}] Shutdown Timer schema or power menu not found`);
            this._settings = null;
            return;
        }
        this._menu = systemItem.menu;
        this._dragging = false;
        this._updating = false;
        this._debounceId = 0;

        this._buildItem();
        this._menuOpenId = this._menu.connect('open-state-changed', (_m, open) => {
            if (open)
                this._syncFromState();
        });
        this._settingsIds = [
            this._settings.connect('changed::shutdown-timestamp-value', () => this._syncFromState()),
            this._settings.connect('changed::shutdown-mode-value', () => this._syncFromState()),
        ];
        this._syncFromState();

        this._hideTile();
    }

    disable() {
        if (!this._settings)
            return;
        this._clearDebounce();
        this._restoreTile();
        this._menu.disconnect(this._menuOpenId);
        this._settingsIds.forEach(id => this._settings.disconnect(id));
        this._settingsIds = null;
        this._separator.destroy();
        this._item.destroy();
        this._item = this._separator = this._menu = null;
        this._settings = null;
    }

    _loadTimerSettings() {
        const dirs = [];
        const ext = Main.extensionManager.lookup(ST_UUID);
        if (ext?.path)
            dirs.push(GLib.build_filenamev([ext.path, 'schemas']));
        dirs.push(GLib.build_filenamev([GLib.get_user_data_dir(),
            'gnome-shell', 'extensions', ST_UUID, 'schemas']));
        for (const dir of dirs) {
            if (!GLib.file_test(dir, GLib.FileTest.IS_DIR))
                continue;
            const src = Gio.SettingsSchemaSource.new_from_directory(
                dir, Gio.SettingsSchemaSource.get_default(), false);
            const schema = src.lookup(ST_SCHEMA, true);
            if (schema)
                return new Gio.Settings({settings_schema: schema});
        }
        return null;
    }

    // ---- hide the separate Shutdown Timer quick settings tile ----
    _grid() {
        return Main.panel.statusArea.quickSettings?.menu?._grid ?? null;
    }

    _isTimerTile(actor) {
        return actor?.constructor?.name === 'ShutdownTimerItem';
    }

    _hideTile() {
        const grid = this._grid();
        if (!grid)
            return;
        this._hiddenTiles = new Set();
        const hide = a => {
            if (this._isTimerTile(a)) {
                a.hide();
                this._hiddenTiles.add(a);
            }
        };
        grid.get_children().forEach(hide);
        this._gridAddedId = grid.connect('child-added', (_g, a) => hide(a));
    }

    _restoreTile() {
        const grid = this._grid();
        if (grid && this._gridAddedId)
            grid.disconnect(this._gridAddedId);
        this._gridAddedId = 0;
        this._hiddenTiles?.forEach(a => {
            try {
                a.show();
            } catch {}
        });
        this._hiddenTiles = null;
    }

    // ---- minutes <-> Shutdown Timer's slider setting ----
    _max() {
        return Math.max(STEP_MIN, this._settings.get_int('shutdown-max-timer-value'));
    }

    _minutesToSetting(min) {
        const r = this._settings.get_double('nonlinear-shutdown-slider-value');
        const x = Math.min(1, Math.max(0, min / this._max()));
        return 100 * (r === 0 ? x : Math.log1p(x * Math.expm1(r)) / r);
    }

    // Our slider is linear: 0 = off, 1 = max minutes, snapped to STEP_MIN.
    _sliderMinutes() {
        return Math.round(this._slider.value * this._max() / STEP_MIN) * STEP_MIN;
    }

    // ---- UI ----
    _buildItem() {
        this._separator = new PopupMenu.PopupSeparatorMenuItem();
        this._item = new PopupMenu.PopupBaseMenuItem({activate: false});
        this._item.add_style_class_name('stdlg-item');

        const icon = new St.Icon({
            icon_name: 'system-shutdown-symbolic', style_class: 'popup-menu-icon',
        });
        this._slider = new Slider(0);
        this._slider.x_expand = true;
        this._slider.y_align = Clutter.ActorAlign.CENTER;
        this._slider.accessible_name = 'Power off timer';
        this._label = new St.Label({
            style_class: 'stdlg-label', y_align: Clutter.ActorAlign.CENTER, text: '',
        });

        this._item.add_child(icon);
        this._item.add_child(this._slider);
        this._item.add_child(this._label);
        // Let keyboard focus on the row drive the slider.
        this._item.connect('key-press-event', (_a, event) => this._slider.emit('key-press-event', event));
        this._item.connect('scroll-event', (_a, event) => this._slider.emit('scroll-event', event));

        this._slider.connect('drag-begin', () => {
            this._dragging = true;
            this._clearDebounce();
        });
        this._slider.connect('drag-end', () => {
            this._dragging = false;
            this._apply();
        });
        this._slider.connect('notify::value', () => {
            if (this._updating)
                return;
            this._updateLabel(this._sliderMinutes());
            if (!this._dragging)
                this._scheduleApply();
        });

        this._menu.addMenuItem(this._separator);
        this._menu.addMenuItem(this._item);
    }

    _updateLabel(min) {
        this._label.text = min > 0
            ? GLib.DateTime.new_now_local().add_minutes(min).format('%H:%M')
            : '';
    }

    _syncFromState() {
        if (!this._item || this._dragging || this._debounceId)
            return;
        const deadline = this._settings.get_int('shutdown-timestamp-value');
        const mode = this._settings.get_string('shutdown-mode-value');
        let min = 0;
        if (deadline > -1 && mode === 'PowerOff') {
            const left = deadline - GLib.DateTime.new_now_utc().to_unix();
            min = Math.max(1, Math.ceil(left / 60));
        }
        this._updating = true;
        this._slider.value = Math.min(1, min / this._max());
        this._updating = false;
        this._label.text = min > 0
            ? GLib.DateTime.new_from_unix_utc(deadline).to_local().format('%H:%M')
            : '';
    }

    _scheduleApply() {
        this._clearDebounce();
        this._debounceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, KEY_DEBOUNCE_MS, () => {
            this._debounceId = 0;
            this._apply();
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearDebounce() {
        if (this._debounceId) {
            GLib.source_remove(this._debounceId);
            this._debounceId = 0;
        }
    }

    async _callTimer(shutdown, action) {
        await Gio.DBus.session.call(
            'org.gnome.Shell', ST_PATH, ST_IFACE, 'ScheduleShutdown',
            new GLib.Variant('(bs)', [shutdown, action]),
            null, Gio.DBusCallFlags.NONE, -1, null);
    }

    _apply() {
        this._clearDebounce();
        const min = this._sliderMinutes();
        const scheduled = this._settings.get_int('shutdown-timestamp-value') > -1;
        let p;
        if (min > 0) {
            this._settings.set_double('shutdown-slider-value', this._minutesToSetting(min));
            p = this._callTimer(true, 'PowerOff');
        } else if (scheduled) {
            p = this._callTimer(false, '');
        } else {
            this._syncFromState();
            return;
        }
        p.catch(e => {
            logError(e, `[${this.uuid}] ScheduleShutdown failed`);
            Main.notifyError('Shutdown Timer', e.message);
        });
    }
}
