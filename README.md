<p align="center"><img src="assets/logo.png" width="128" alt=""></p>

# Shutdown Timer in Power Menu

A GNOME Shell extension that puts a power-off timer slider in the power menu
of Quick Settings, right under Log Out.

Drag the slider to pick a time. The time the computer will turn off is shown
next to it. Drag it back to 0 to cancel the timer.

![The power menu with the timer slider under Log Out](screenshots/power-menu.png)

## Why

[Shutdown Timer](https://github.com/Deminder/ShutdownTimer) by Deminder works
well, but it adds its own big tile to Quick Settings. I only use it to turn the
laptop off after some time, so I wanted it next to the other power options
instead.

This extension does not schedule anything by itself. It talks to Shutdown
Timer over D-Bus, so the countdown, the on-screen messages and the actual
shutdown all come from Shutdown Timer. The Shutdown Timer tile is hidden while
this extension is on, and comes back when you turn it off.

## Requirements

- GNOME Shell 50
- [Shutdown Timer](https://extensions.gnome.org/extension/4372/shutdowntimer/)
  installed and turned on. Keep it on, it is the backend.

## Install

```sh
git clone https://github.com/melihcimen/gnome-shutdown-timer-power-menu.git
cd gnome-shutdown-timer-power-menu
make install
```

Log out and log back in, then:

```sh
gnome-extensions enable shutdown-timer-power-menu@melihcimen.github.io
```

## Details

- The slider moves in 5 minute steps. The maximum is Shutdown Timer's own
  "max timer" setting (180 minutes by default).
- The timer starts when you let go of the slider. With the keyboard it starts
  0.7 seconds after the last key press.
- Only "Power Off" is used. For suspend or restart timers, use Shutdown
  Timer's own settings.

## License

GPL-3.0-or-later, the same as Shutdown Timer. See [LICENSE](LICENSE).
