# <img src="build/icon.svg" width="44" align="center" alt=""> Peripheral Hub

**One free Windows program for your keyboard and your mouse.** It replaces two separate configuration websites, Wootility for the Wooting 60HE and mouse.xyz for the G-Wolves Lycan 8K, and it also finds and tests keyboards and mice of other brands.

It is a normal desktop program: no browser tab, no account, no background server, no telemetry. It talks to your devices directly over USB, and saves settings on the devices themselves.

![The home screen: a keyboard and a mouse on a desk mat, with their main settings below](docs/images/home.png)

| | |
|---|---|
| ![Keyboard screen with live key travel](docs/images/keyboard.png) | ![Mouse screen with DPI stages](docs/images/mouse.png) |
| Per-key actuation and Rapid Trigger, with live travel | DPI, polling, buttons, debounce, sensor and power |

The pictures show simulated devices. In the program you see photos of your own, fetched from their makers' websites.

> **Unofficial.** This is a hobby project and not affiliated with or endorsed by Wooting, G-Wolves or any other brand named here. It writes settings to your hardware, so use it at your own risk, and try one small change first.

## Get it running

You need Windows 10 or 11 (64-bit) and an up-to-date [Node.js](https://nodejs.org) (the current 22, 24 or newer).

```
git clone https://github.com/kapreii/peripheral-hub.git
cd peripheral-hub
npm install
npm start
```

To make a program folder you can keep and run without Node:

```
npm run package:win
```

That puts a zip in `release/`. Unzip it anywhere and start **Peripheral Hub.exe**. Windows SmartScreen may warn the first time, because the exe isn't code-signed: choose **More info**, then **Run anyway**.

Close Wootility and mouse.xyz while you use the hub. Two programs talking to one device at the same time can interfere.

## What it can do

The hub finds your devices by itself, also when you plug one in later. Number settings have a slider plus an exact-number box. A change is saved when you let go, and then read back from the device. If the device didn't keep it, the hub says so.

### Wooting 60HE (ARM), 60HE+ and 60HE v2

Laid out like Wootility: tabs on the left, a picture of your keyboard on top (it stays in view while you scroll), and the settings for the tab below it.

- **Selecting keys:** click a key, or press and drag across several. Starting a drag on a selected key removes keys instead.
- **Live travel:** the Actuation and Rapid Trigger tabs show a switch cut open that follows the key you are pressing, its depth in mm, and a trace of the last four seconds. A key turns amber when the keyboard itself says it has actuated.
- **Quick selections:** WASD, letters, numbers, modifiers.
- **Actuation Point:** each key shows its actuation point. Select keys and drag the slider (0.1 to 4.0 mm), use a preset, or set the default for every key. **Tachyon mode** is here too (the keyboard turns RGB effects off while it is on).
- **Rapid Trigger:** per key, on or off, sensitivity, a separate sensitivity for letting go, and continuous mode, plus the profile default. Moving the sensitivity also turns Rapid Trigger on for those keys.
- **Remap:** main layer and Fn layers 1 to 3. Drag a key from the list onto the keyboard, or click one in the list and then click the key. Changed keys are outlined. **Right-click a key** to put back its original key. Includes "Disable key" and "Restore main layer to default" (asks first). The hub won't let you remove your last Fn key while an Fn layer still has keys on it.
- **Advanced Keys:** Rappy Snappy, Snappy Tappy (SOCD, with all 5 priority modes), Dynamic Keystroke (4 bindings × 4 press points), Mod Tap (with hold time) and Toggle Key. How often their actions are sent can be slowed down for games that miss short presses. Active ones are listed with a Remove button and marked on the keyboard picture.
- **RGB Settings:** paint selected keys or the whole keyboard, brightness, and 16 effects with their own options (speed, direction, theme and so on).
- **Profiles:** switch, rename, copy to another slot, save to a backup file and restore from one. The timers for dimming the lights, the debounce filter and Num Lock are here too. If you switch on the keyboard itself, the hub notices before writing and shows the new profile.
- **Firmware check:** compares your firmware with the newest one named in Wooting's public release notes. Install updates with Wootility.

### G-Wolves Lycan 8K (3955)
- A picture that lights the button you press, with a report-rate meter and a double-click tester
- Battery level and charging state (refreshes every minute)
- Polling rate: 125 to 8000 Hz
- DPI: 1 to 7 stages from 1 to 40000 DPI, with presets. X and Y can differ per stage
- Buttons: each of the 5 can be a mouse button, DPI or polling switch, scroll, media key or app, rapid fire (time and clicks), a keyboard shortcut you press, or disabled. Left and right SPDT
- Click filtering: press, release and wheel debounce, with the six levels mouse.xyz offers
- Sensor: lift-off (0.7 to 1.6 mm), angle (-30° to +30°), center position (-100 to 101), Motion Sync, angle snapping, competitive mode
- Power and range: sleep time (30 to 600 s) and long distance mode

If the mouse is asleep when the hub starts, move it and the hub picks it up.

**Left Click lock.** The hub never allows a change that would leave no button bound to Left Click. The Left button's dropdown locks when it is your only Left Click, and the driver refuses the change even if the screen is bypassed. If the bindings can't be read, every button change is refused.

### Other brands

Under **Also plugged in** the hub lists every other keyboard and mouse Windows knows. Opening one gives you a key tester or a mouse tester. If the open-source OpenMouse project has a driver for it, you also get the settings that driver supports, for example polling rate, DPI, lift-off, Motion Sync, debounce, brightness or lighting effect.

### Settings (the cog in the corner)

<img src="docs/images/settings.png" width="620" alt="The settings screen with 16 themes">

- 16 themes for the whole hub, including a pitch black and a high contrast one
- The desk has its own color: the same as the theme, the desk of any other theme, or a color of your own
- Start with Windows, start in the tray, and keep running in the tray when you close the window. All three are off until you switch them on. "Start with Windows" adds one entry for your user account; if you move the hub's folder, switch it off and on again
- Device photos: on or off, the mouse's color, or a picture of your own (the mouse itself does not report its color, so it starts on black)

## What works on real hardware

- **Partly tested on real hardware.** On a real 60HE (ARM, firmware 2.14.2) and a Lycan 8K, reading all settings, live key travel and saving lift-off, angle and switches on the mouse are confirmed. Everything else was run end to end against simulated devices that are deliberately awkward: writes show up late, replies go missing, the cable is pulled mid-save, the mouse sleeps. Try one small change first.
- **Gamepad** is shown but can't be changed. On Wooting boards it uses a separate profile system, and switching it on resets the keyboard. The open driver this hub uses calls those writes unsafe, so the tab explains this and points you to Wootility.
- **Live travel** reads the same data stream as Wooting's own analog SDK. If your keyboard doesn't offer it, keys only show as up or down and the hub says so.
- **Photos** exist for Wooting, G-Wolves, Keychron, LAMZU, Pulsar, Glorious, WLMouse and Razer, when the maker still lists the model. Otherwise the hub draws the device. Photos belong to their makers and are not part of this program.
- **Other brands** use community drivers that were not tested here on real devices. The hub reads the device again after each change and says when a value was not kept.
- **The report-rate meter** counts what reaches the window. Windows can deliver less than the mouse sends.
- Other Wooting boards (80HE, Two HE, UwU) are recognised but not changed: the hub only knows the 60HE's key positions, and writing with the wrong picture would remap the wrong keys. The picture is the ANSI layout.
- The original 60HE comes in an AVR version and an ARM version. The hub can only change settings on ARM-based boards, and it tells you which one you have.
- Other G-Wolves mice behind the same 8K receiver are recognised but not written to, because their memory layout differs.
- Not implemented: Wooting macros and gamepad profiles; Lycan lighting, macros, DPI lock, firmware updates and factory reset.


## Privacy

The hub contacts the internet for two things only:

- **wooting.io**, to read the public firmware release notes.
- **Product photos.** It looks up the model name of your keyboard and mouse on the maker's own website and downloads the picture. Photos stay on your computer and are checked again after 30 days. You can switch this off in Settings.

It never sends serial numbers or anything you type.

## Change it

Fork it, change what you like, and open a pull request if you want to share it. Bug reports and device logs are just as welcome.

```
npm test               # unit tests
npm run e2e            # the real program against a simulated keyboard and mouse (Linux, needs Chrome)
npm run build          # dist/ and dist-electron/
npm run package:win    # Windows zip in release/
npm run icon           # draws the icon again (needs rsvg-convert)
```

| Where | What |
|---|---|
| `electron/` | The desktop shell: window, tray, start with Windows, photo downloads |
| `src/drivers/wooting/` | Everything sent to the keyboard: actuation, Rapid Trigger, remapping, advanced keys, lights, profiles |
| `src/drivers/lycan/` | Everything sent to the mouse, including the Left Click lock |
| `src/core/` | Finding devices, the job queue, firmware check, diagnostics |
| `src/live/` | Live key travel and the mouse tester |
| `src/ui/` | The screens. No framework: functions that return HTML |
| `src/ui/themes.ts` | The themes. Each needs one line, and `npm test` checks that it is readable |
| `test/`, `scripts/e2e/` | Unit tests, and the simulated devices for the end-to-end tests |
| `docs/` | What is known about both USB protocols, and where each fact came from |

**Something doesn't save?** On the keyboard screen, open **Diagnostics** at the bottom and press **Copy diagnostics**. Put the text in an [issue](https://github.com/kapreii/peripheral-hub/issues). It holds the settings traffic with your devices, never what you type or your keyboard's serial number.

**Adding a device:** other Wooting boards need their key positions in `src/drivers/wooting/layout.ts`. Other G-Wolves mice need their own memory map, because addresses differ between models. Please only add writes that were confirmed on a real device.

## Credits and license

Made by [kaprei](https://github.com/kapreii), built with Claude.

- [OpenMouse](https://www.npmjs.com/package/@openmouse/keyboard-protocol) for the Wooting driver and the drivers for other brands
- [node-hid](https://github.com/node-hid/node-hid) and [Electron](https://www.electronjs.org)
- [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute

Free software under the [GNU Affero General Public License v3.0 or later](LICENSE), because the OpenMouse drivers use it. You may use, change and share it. If you share a changed version, share its source under the same license too.

Product names and photos belong to their makers.
