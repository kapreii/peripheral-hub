# <img src="build/icon.svg" width="44" align="center" alt=""> Peripheral Hub

**One free Windows program for gaming keyboards, mice, microphones, headsets, Stream Decks, webcams and controllers, whatever the brand.** Every maker has its own website or app for its settings. This hub finds what you have plugged in and puts it on one desk.

It is a normal desktop program: no browser tab, no account, no background server, no telemetry. It talks to your devices directly over USB, and saves settings on the devices themselves.

![The home screen: a keyboard and a mouse on a desk mat, with their main settings below](docs/images/home.png)

| | |
|---|---|
| ![Keyboard screen with live key travel](docs/images/keyboard.png) | ![Mouse screen with DPI stages](docs/images/mouse.png) |
| Per-key actuation and Rapid Trigger, with live travel | DPI, polling, buttons, debounce, sensor and power |

The pictures show simulated devices. In the program you see photos of your own, fetched from their makers' websites.

> **Unofficial.** This is a hobby project and not affiliated with or endorsed by Wooting, G-Wolves or any other brand named here. It writes settings to your hardware, so use it at your own risk, and try one small change first.

## Get it

You need Windows 10 or 11 (64-bit).

1. Download **Peripheral-Hub-Setup** from the [newest release](https://github.com/kapreii/peripheral-hub/releases/latest) and run it. It installs for your own account, in `%localappdata%\Programs\peripheral-hub`, and needs no administrator rights.
2. Windows SmartScreen may warn, because the program isn't code-signed: choose **More info**, then **Run anyway**.

Later versions come through **Settings > Check for updates**. If you would rather not install anything, the zip in the same release runs from any folder.

Close Wootility, mouse.xyz and similar pages while you use the hub. Two programs talking to one device at the same time can interfere. mouse.xyz reads the mouse once, when it connects, so press its Refresh button to see what the hub changed. Wootility remembers your profiles in the browser and reads the keyboard again only when the keyboard's save counter has moved; since 0.10.1 the hub moves it with every change, so open or refresh Wootility to see them.

## Which devices work

Every maker uses its own way of talking to its devices, so finding a device and changing its settings are two different things.

| | What you get |
|---|---|
| **Wooting 60HE (ARM), 60HE+, 60HE v2** and **G-Wolves Lycan 8K** | Their own screens with nearly everything the maker's website offers |
| **Brands with an open driver** (below) | The settings that driver can read and change for your model, such as DPI stages, polling rate, buttons, debounce, lift-off, sensor switches, lighting and profiles |
| **Everything else** | It is found and shown, and you can test its keys, buttons and report rate |

Open drivers come from the [OpenMouse project](https://github.com/OpenMouse-Project). Which models each one covers differs per brand.

- **Mice:** 8BitDo, A4Tech, AJAZZ, Amkette, Angry Miao, ASUS, ATK / VXE, Attack Shark, AULA, Bloody, Cooler Master, Corsair, Dareu, Darmoshark, Delux, Endgame Gear, Fantech, Finalmouse, Glorious, GravaStar, G-Wolves, HECATE, Hitscan, HyperX, Incott, Keychron, Lamzu, LEOBOG, Logitech, MCHOSE, Microsoft, moddoMOUSE, Motospeed, Ninjutso, Orbital, Pulsar, Rapoo, RAWM, Razer, Redragon, ROCCAT, Ryunix, Scyrox, SteelSeries, Teevolution, Thermaltake, VAXEE, VGN, WALLHACK, WLMouse, Wooting, Xiaomi, Zaunkoenig and others
- **Keyboards:** AJAZZ, Arbiter Studio, ATK, Attack Shark, AULA, Glorious, Holtek, Keychron, Kochi, Logitech, MCHOSE, Razer, Redragon, SteelSeries, Wooting, Wuque Studio, and any board with VIA firmware

## What it can do

The hub finds your devices by itself, also when you plug one in later. Number settings have a slider plus an exact-number box. A change is saved when you let go, and then read back from the device. If the device didn't keep it, the hub says so.

### Wooting 60HE (ARM), 60HE+ and 60HE v2

Laid out like Wootility: tabs on the left, a picture of your keyboard on top (it stays in view while you scroll), and the settings for the tab below it.

- **Selecting keys:** click a key, or press and drag across several. Starting a drag on a selected key removes keys instead.
- **Live travel:** the Actuation and Rapid Trigger tabs show a switch cut open, with a spring that closes up as you press, its depth in mm, and a trace of the last four seconds. A key turns amber when the keyboard itself says it has actuated.
- **Quick selections:** WASD, letters, numbers, modifiers.
- **Actuation Point:** each key shows its actuation point. Select keys and drag the slider (0.1 to 4.0 mm), use a preset, or set the default for every key. **Tachyon mode** is here too. As in Wootility, it lowers the light to 70 % and the keyboard keeps RGB effects off while it is on.
- **Rapid Trigger:** per key, on or off, sensitivity, a separate sensitivity for letting go, and continuous mode, plus the profile default. Moving the sensitivity also turns Rapid Trigger on for those keys.
- **Remap:** main layer and Fn layers 1 to 3. Drag a key from the list onto the keyboard, or click one in the list and then click the key. Changed keys are outlined. **Right-click a key** to put back its original key. Includes "Disable key" and "Restore main layer to default" (asks first). The hub won't let you remove your last Fn key while an Fn layer still has keys on it.
- **Advanced Keys:** Rappy Snappy, Snappy Tappy (SOCD, with all 5 priority modes), Dynamic Keystroke (4 bindings × 4 press points), Mod Tap (with hold time) and Toggle Key. How often their actions are sent can be slowed down for games that miss short presses. Active ones are listed with a Remove button and marked on the keyboard picture.
- **RGB Settings:** paint selected keys or the whole keyboard, brightness, and 16 effects with their own options (speed, direction, theme and so on). During Tachyon the brightness stops at 70 %, which you can lift after a warning.
- **Profiles:** add up to four (a copy of the current one or a clean start), switch, rename, copy to another one and delete. Adding and deleting needs keyboard firmware 2.10 or newer.
- **Saved in the hub:** keep as many profiles as you like in the hub itself, and load any of them back onto the keyboard. Before a profile is replaced or deleted, the hub keeps a copy of what was in it, so you can go back; the last five stay. You can still save one to a file, to share it or keep it elsewhere. The timers for dimming the lights, the debounce filter and Num Lock are here too. If you switch profile on the keyboard itself, the hub follows.
- **Saved and running:** the keyboard holds a saved profile and a copy it runs. The hub loads what it saved right away, and says so when the keyboard is doing something else, with one button to put it right.
- **Firmware check:** compares your firmware with the newest one named in Wooting's public release notes. Install updates with Wootility.

### G-Wolves Lycan 8K (3955)
- A picture that lights the button you press, a double-click tester, and a report-rate meter you can switch on
- Works through the receiver, on the cable, and with both plugged in
- Battery level, live. While it charges, the battery turns green with a bolt in it
- Polling rate: 125 to 8000 Hz
- DPI: 1 to 7 stages from 1 to 40000 DPI, with presets. Axis Sync off sets X and Y apart
- Buttons: each of the 5 can be a mouse button, DPI or polling switch, scroll, media key or app, rapid fire (time and clicks), a keyboard shortcut you press, or disabled. Left and right SPDT
- Click debounce in the same six levels as mouse.xyz, or exact times with DIY. Wheel debounce is under More settings
- Sensor: lift-off (0.7 to 1.6 mm), angle (-30° to +30°), center position (-100 to 101), Motion Sync, angle snapping, competitive mode
- Power and range: sleep time (30 to 600 s) and long distance mode

If the mouse is asleep when the hub starts, move it and the hub picks it up.

**Left Click lock.** The hub never allows a change that would leave no button bound to Left Click. The Left button's dropdown locks when it is your only Left Click, and the driver refuses the change even if the screen is bypassed. If the bindings can't be read, every button change is refused.

### Other brands

Your keyboard and mouse lie on the desk under their own name, whatever the brand, and further ones are listed below them. Opening one shows the settings its driver can change, and a tester for keys, buttons and clicks. After each change the hub reads the device again and says when it did not keep a value. Buttons can only be changed as long as one still does a left click.

### Microphones, headsets and audio interfaces

Everything Windows has a sound device for shows up under "Also plugged in", whatever the brand: level, mute, left and right, quality, Windows' own effects, default for everything or for calls, a live level bar and a test sound.

The **HyperX Cloud Alpha Wireless** also shows its battery and its own settings: sidetone, mute, when it turns itself off and spoken messages. Other headsets' own settings are not covered yet.

**Voice filters** work with any microphone: noise removal, rumble filter, noise gate, equalizer, de-esser, compressor and limiter. Record six seconds and switch between with and without while you listen. For Discord, OBS or a game to hear the filtered voice, Windows needs a virtual cable, such as the free [VB-CABLE](https://vb-audio.com/Cable/): choose it as the target in the hub, and its other end, *CABLE Output*, as the microphone in the other program. The filters run as long as the hub does, also in the tray.

### Stream Decks

Switch on "Use this deck with the hub", press a key on the screen, and choose what it does: open a program, a file or a website, press a hotkey, type a text, control music and volume, mute the microphone, switch the voice filters, play a sound, go to a page, or control OBS. Every key can have a title, a color, one of the hub's signs or your own picture. Add as many pages as you like, up to 20.

Keys for the microphone, the filters, recording and streaming get a red frame while that is on. Dials turn the volume of Windows. The deck goes on working while the hub sits in the tray.

This part was built with a simulated deck and the open library that knows all of them, not yet with a real one. If something is off on yours, please [say so](https://github.com/kapreii/peripheral-hub/issues). The touch strips of the + and the Neo stay empty for now.

A deck listens to one program at a time, so quit Elgato's own program first. For OBS, switch on its WebSocket server (Tools, WebSocket Server Settings) and type its password into the hub once; Windows keeps it encrypted for your user account.

### Webcams and controllers

A **webcam** shows its picture and exactly the settings it has: zoom, pan and tilt, brightness, contrast, exposure, white balance, focus and more. Changes go to the camera itself, so other programs see them too. Undo everything, or keep your settings in the hub for when the camera forgets them.

A **controller** shows every button, trigger and stick live. Measure whether a stick drifts, whether it reaches a full circle, and try each rumble motor on its own. The PlayStation DualSense adds its light, the feel of its triggers and its battery. Swapping buttons is not possible: Windows has no common way for that.

Knobs and buttons on a device itself, like the gain and pattern knobs of a Blue Yeti, can't be read or turned by any program.

### Settings (the cog in the corner)

<img src="docs/images/settings.png" width="620" alt="The settings screen: text size, heavier letters, no movement, and themes">

- **Text size** from 80 to 200 %. Everything around the text moves over to make room, so nothing overlaps or gets cut off. Heavier letters and no movement are separate switches
- **Themes:** 16 of them, including a pitch black and a high contrast one, or your own from two colors. The hub starts in Graphite
- **Desk and glow** have their own colors: the same as the theme, another theme's, or your own. The glow can be switched off
- Start with Windows, start in the tray, and keep running in the tray when you close the window. All three are off until you switch them on. "Start with Windows" adds one entry for your user account; if you move the hub's folder, switch it off and on again
- The sidebar slides away with the button in its corner, and stays the way you left it
- Device photos: on or off, the mouse's color, or a picture of your own (the mouse itself does not report its color, so it starts on black)
- **Backup:** everything you set up in the hub in one file, for a new PC or before Windows is installed again. Before one is brought back, the hub says what is in it. Your OBS password is left out
- **Updates:** look for one yourself, or let the hub tell you when a new version is out (off until you switch it on)

Everything you choose is saved right away in `%appdata%\peripheral-hub`, and stays through restarts and updates.

### Size and memory

The installer lets Windows compress the program's own files, so it takes about 145 MB on the disk instead of 330. Most of that is Chromium, the browser engine that draws the window. An open hub uses about 75 MB of memory in three processes (the program, the window, the graphics). In the tray the window is gone from memory too.

## What works on real hardware

- **Partly tested on real hardware.** On a real 60HE (ARM, firmware 2.14.2) and a Lycan 8K, reading all settings, live key travel, saving Rapid Trigger and key colors, and saving lift-off, angle and switches on the mouse are confirmed. Saving lights the way Wootility does, Tachyon's light limit and adding or deleting profiles (0.10.1) follow Wootility's own code and were not yet confirmed on a real keyboard. Everything else was run end to end against simulated devices that are deliberately awkward: writes show up late, replies go missing, the cable is pulled mid-save, the mouse sleeps. Try one small change first.
- **Gamepad** is shown but can't be changed. On Wooting boards it uses a separate profile system, and switching it on resets the keyboard. The open driver this hub uses calls those writes unsafe, so the tab explains this and points you to Wootility.
- **Live travel** reads the same data stream as Wooting's own analog SDK. If your keyboard doesn't offer it, keys only show as up or down and the hub says so.
- **Photos** exist for Wooting, G-Wolves, Keychron, LAMZU, Pulsar, Glorious, WLMouse and Razer, when the maker still lists the model. Otherwise the hub draws the device. Photos belong to their makers and are not part of this program.
- **Other brands** use community drivers that were not tested on real devices with this hub. If yours works, or doesn't, an issue about it helps.
- **The report-rate meter** counts what reaches the window. Windows can deliver less than the mouse sends.
- Other Wooting boards (80HE, Two HE, UwU) are recognised but not changed: the hub only knows the 60HE's key positions, and writing with the wrong picture would remap the wrong keys. The picture is the ANSI layout.
- The original 60HE comes in an AVR version and an ARM version. The hub can only change settings on ARM-based boards, and it tells you which one you have.
- Other G-Wolves mice behind the same 8K receiver are recognised but not written to, because their memory layout differs.
- Not implemented: Wooting macros and gamepad profiles; Lycan lighting, macros, DPI lock, firmware updates and factory reset.


## Privacy

The hub contacts the internet for three things only:

- **wooting.io**, to read the public firmware release notes.
- **Product photos.** It looks up the model name of your keyboard and mouse on the maker's own website and downloads the picture. Photos stay on your computer and are checked again after 30 days. You can switch this off in Settings.
- **github.com**, to look for a newer version, only when you press **Check for updates**, or once a day if you switch on **Tell me when a new version is out**. An update is only started when its checksum is the one GitHub lists.

It never sends serial numbers or anything you type. The microphone is opened only while you use the live level or the test recording, or while the voice filters are on. What it hears stays in the computer's memory and is never saved or sent. A webcam is on only while its picture is shown in the hub, and nothing is recorded. OBS is only talked to on this computer, and only when a key uses it.

## Change it

Fork it, change what you like, and open a pull request if you want to share it. Bug reports and device logs are just as welcome. You need an up-to-date [Node.js](https://nodejs.org) (the current 22, 24 or newer).

```
git clone https://github.com/kapreii/peripheral-hub.git
cd peripheral-hub
npm install
npm start              # build and open the hub
npm test               # unit tests
npm run e2e            # the real program against a simulated keyboard and mouse (Linux, needs Chrome)
npm run build          # dist/ and dist-electron/
npm run package:setup  # installer and zip in release/ (on Windows)
npm run icon           # draws the icon again (needs rsvg-convert)
```

| Where | What |
|---|---|
| `electron/` | The desktop shell: window, tray, start with Windows, photo downloads |
| `src/drivers/wooting/` | Everything sent to the keyboard: actuation, Rapid Trigger, remapping, advanced keys, lights, profiles |
| `src/drivers/lycan/` | Everything sent to the mouse, including the Left Click lock |
| `src/core/generic.ts` | Turns any OpenMouse driver into settings on the screen |
| `src/core/` | Finding devices, the job queue, firmware check, diagnostics |
| `electron/sound/` | Windows' sound devices, through its own sound system |
| `src/sound/` | The voice filters (`chain.ts`) and the way sound takes through them (`rig.ts`) |
| `src/gear/` | Which sound devices belong together, and what their screens do |
| `src/live/` | Live key travel and the mouse tester |
| `src/ui/` | The screens. No framework: functions that return HTML |
| `src/ui/themes.ts` | The themes. Each needs one line, and `npm test` checks that it is readable |
| `test/`, `scripts/e2e/` | Unit tests, and the simulated devices for the end-to-end tests |
| `.github/workflows/build.yml` | Tests every change on Windows with the real installer, and publishes a release when you press Run workflow |
| `docs/` | What is known about both USB protocols, and where each fact came from |

**Something doesn't save?** Open **Settings**, go to **Something not working?** and press **Copy diagnostics** right after it happened. It covers every device. Put the text in an [issue](https://github.com/kapreii/peripheral-hub/issues). It holds the settings traffic with your devices, never what you type or your keyboard's serial number.

**Adding a device:** for a new brand, a driver in the [OpenMouse project](https://github.com/OpenMouse-Project) makes it work here too. Other Wooting boards need their key positions in `src/drivers/wooting/layout.ts`. Other G-Wolves mice need their own memory map, because addresses differ between models. Please only add writes that were confirmed on a real device.

## Credits and license

Made by [kaprei](https://github.com/kapreii), built with Claude.

- [OpenMouse](https://www.npmjs.com/package/@openmouse/keyboard-protocol) for the Wooting driver and the drivers for other brands
- [node-hid](https://github.com/node-hid/node-hid), [Koffi](https://koffi.dev) and [Electron](https://www.electronjs.org)
- [RNNoise](https://gitlab.xiph.org/xiph/rnnoise) by Jean-Marc Valin and Xiph.Org for the noise removal (BSD-3-Clause), in the WebAssembly build by [Shiguredo](https://github.com/shiguredo/rnnoise-wasm) (Apache-2.0) and [sapphi-red](https://github.com/sapphi-red/web-noise-suppressor) (MIT)
- [@elgato-stream-deck/core](https://github.com/Julusian/node-elgato-stream-deck) by Julian Waller and contributors (MIT), which knows how every Stream Deck talks
- Sony's own Linux driver [hid-playstation](https://github.com/torvalds/linux/blob/master/drivers/hid/hid-playstation.c), which documents how the DualSense talks
- [HeadsetControl](https://github.com/Sapd/HeadsetControl), [HyperHeadset](https://github.com/LennardKittner/HyperHeadset) and [HyperXAlphaAccesible](https://github.com/hxebolax/HyperXAlphaAccesible), whose authors worked out how the HyperX headset talks
- [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute

Free software under the [GNU Affero General Public License v3.0 or later](LICENSE), because the OpenMouse drivers use it. You may use, change and share it. If you share a changed version, share its source under the same license too.

Product names and photos belong to their makers. The X logo (`src/assets/x-logo.svg`) belongs to X Corp. and is not covered by the license above.
