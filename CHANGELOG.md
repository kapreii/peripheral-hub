# Changelog

## 0.14.0 (2026-12-23)

A review of the whole program. Each fix has a test that failed before it.

New:

- **Backup:** Settings > Backup puts everything you set up in the hub into one file: looks, saved keyboard profiles, Stream Deck pages, voice filters, camera settings and your own pictures. Before one is brought back, the hub says what is in it
- **Safety copies:** before a keyboard profile is replaced or deleted, the hub keeps what was in it. The last five are under Profiles
- **Tell me when a new version is out:** looks once a day. Off until you switch it on
- **Copy diagnostics** is now in Settings, for every device. It also holds what went wrong in the background and what a HyperX headset answered
- OBS on another port than the usual one can be used
- The hub's program file can't be used any more to run other code, and a changed one doesn't start

Fixed:

- A crashed window stayed empty until you restarted the hub. It now comes back by itself, and so do the voice filters
- Screens for microphones, webcams and controllers waited for slow devices before they opened (three seconds with a slow microphone), and could pull you back after you had already gone elsewhere. They open at once now
- An update that stopped halfway through its download hung forever, and a download arriving in uneven pieces could be put together in the wrong order. The checksum always refused such a file, but the update then failed for no visible reason
- Settings could fail to save while a virus scanner or backup program held the file for a moment
- The window forgot that it was maximized
- Text you were typing, such as the OBS password, could disappear when the page redrew itself
- A new OBS password or port only counted once the attempt with the old one had given up
- The red frame on a Stream Deck's mute key could come late
- Two parts of the program could each start the Stream Deck service at the same moment

## 0.13.1 (2026-12-22)

- The Back arrow is always there on every page, also while the bar on the left is out
- Fixed: "The headset's dongle did not answer" when switching a HyperX Cloud Alpha Wireless setting, such as sidetone. The headset can take seconds to follow and doesn't always confirm, so the hub now asks it how it is until the change shows, and says that it is waiting
- Fixed: the headset's battery in the menu stayed behind the one on its page
- Changed: the slider for how loud you hear yourself is gone for now. Its scale turned out to be unknown, and a wrong value can be painfully loud
- Fixed: the bar on the left closed itself after it was opened in a narrow window and the window was made wider

## 0.13.0 (2026-12-22)

- **Stream Decks**, every model from the Mini to the XL, the +, the Neo and the Pedal. Pages of keys with your own titles, colors, signs or pictures. A key can open programs and websites, press hotkeys, type text, control music and volume, mute the microphone, switch the voice filters, play sounds, change pages, and control OBS (scenes, recording, streaming, replay, mute)
- **Soundboard:** a sound on a deck's key is heard by you, and by others too when a cable for the voice filters is chosen
- Keys show a red frame while the microphone is muted, the filters are on, or OBS records or streams
- Decks work while the hub is in the tray. They are left alone until you switch them on, because Elgato's program and the hub can't both use one
- Fixed: the bar on the left jumped to its end when the page redrew itself while it was sliding, for example right after the start
- Fixed: cards on the home screen moved down by themselves while the devices were being read at the start, so a click could miss them
- Fixed: saving anything on a Wooting keyboard could switch its lights back on when they had been turned off or down on the keyboard itself. The light now stays the way it is unless you move its slider, lights that are off are no longer reported as a problem, and the brightness on the screen follows the keyboard's own keys
- Fixed: pressing Tab after typing in a field could lose your place on the settings, sound and camera screens

## 0.12.0 (2026-12-22)

- **Microphones, headsets, speakers and audio interfaces** of any brand: level, mute, left and right, quality, Windows' own effects, the default for everything or for calls, a live level and a test sound. A microphone with a headphone jack is one device, not two
- **HyperX Cloud Alpha Wireless:** battery (live), sidetone and its level, mute, when it turns itself off, and spoken messages. Kept in the headset and read back after each change
- **Voice filters** for any microphone: noise removal, rumble filter, noise gate, 5-band equalizer, de-esser, compressor and limiter, with four starting points. Record six seconds and switch between with and without while it plays
- The filters can go to a virtual cable, so Discord, OBS and games hear them, and keep running while the hub is in the tray
- The microphone is only opened when you press a button for it or have the filters on, and nothing is sent or kept
- When you allow the microphone in Windows while the hub is open, the hub notices by itself
- **Webcams** of any brand: the picture, and every setting the camera has, such as zoom, brightness, exposure, white balance and focus. Undo everything, or keep your settings in the hub and bring them back with one press
- **Controllers** of any brand: every button, trigger and stick live, a drift test, a circle test, and each rumble motor on its own. DualSense also gets its light, trigger feel and battery

## 0.11.2 (2026-12-22)

- Fixed: Tachyon mode was saved but never ran on newer Wooting firmware ("the keyboard still runs its old settings"). The keyboard keeps Tachyon in two places and the hub wrote only one; it now writes both, as Wootility does. Switch Tachyon on once more after this update
- The note about a keyboard that isn't using everything in its profile names only what is different

## 0.11.1 (2026-12-22)

- Fixed: cards, the sidebar and screens jumped instead of gliding on computers where Windows' animation effects are off. The hub's own "No movement" switch decides now
- The whole card of a device can be pressed and rises smoothly when you point at it, instead of only its picture
- With the sidebar closed, every device's screen has a Back button; it goes away while the sidebar is open
- The mouse's battery level is live: read every 10 seconds, on the cable or off it, and changed in place. A mouse that rests on its battery is left alone, so asking never keeps it awake
- Fixed: the default actuation could show as 0.199… mm instead of 0.2
- kaprei's name in the corner is now the X logo, in a quiet tone of the theme

## 0.11.0 (2026-12-22)

- A new look. The pages are in a sidebar that slides in and out, and Graphite is the theme the hub starts with. A theme you already picked stays
- Pictures of your devices are sharp: they are fetched larger and drawn at exactly the size they have on your screen
- Pointing at a device on the home screen makes it rise smoothly
- **Reading and comfort** in Settings: text size from 80 to 200 % with everything else moving over to make room, heavier letters, and a switch for no movement
- A theme of your own from two colors, a color of your own for the glow, and the glow can be switched off
- Settings are written so that a crash or power cut can't damage them. They stay through restarts and updates
- Keyboard profiles can be saved in the hub itself and loaded back from there. Saving to a file is still possible
- When the keyboard isn't running what it saved, you can now also keep what it runs
- Fixed: a Lycan that was plugged in to charge "did not answer". On its cable it is a second USB device next to its receiver; the hub now asks both and uses the one that answers, and goes back when you unplug it
- The mouse's battery turns green with a bolt while it charges, and says so
- The spring in the live travel picture closes up as you press, instead of getting narrower
- Takes far less room on the disk (about 145 MB instead of 430), and runs as three processes instead of four

## 0.10.1 (2026-12-22)

- Fixed: brightness and effects were not saved on a real 60HE ("it still reads the old value"). They now go out the way Wootility saves them
- Fixed: a saved change could wait in the keyboard until it was plugged in again, Tachyon mode for one. The hub now makes the keyboard run what it saved, checks that it does, and points out when it does something else
- Tachyon mode works as in Wootility: it lowers the light to 70 %, brightness stops there until you allow more, and effects wait
- New keyboard profiles: add up to four, as a copy or a clean start, and delete them again (keyboard firmware 2.10 or newer)
- The hub follows when you switch profile on the keyboard itself, and shows only the profiles that exist
- Wootility now notices what the hub changed: the hub moves the save counter it looks at
- Static is no longer mixed up with the Analog bomb effect, and lights at 0 % are pointed out
- Backups and copies of a profile include its gamepad settings

## 0.10.0 (2026-12-22)

- An installer, and **Check for updates** in Settings, which gets new versions from the releases on GitHub
- Pointing at the keyboard or mouse on the home screen lifts it, and both have a soft light under them in the theme's color
- Only the pictures open a device now, not the text under them
- The Lycan's screen follows mouse.xyz: Click debounce in six levels with a DIY switch for exact times, Axis Sync, and Motion Sync, angle snapping and wheel debounce under More settings
- The report rate is only tracked after pressing Track reports, and can be stopped again
- Keyboards and mice of any brand lie on the desk themselves. With an open driver you can now also change every DPI stage, the buttons, lighting, sensor angle and more
- Coming back to the hub reads the mouse again, so changes made on mouse.xyz show up

## 0.9.0 (2026-12-22)

- The home screen is a still picture and costs next to nothing while you type or move the mouse
- Settings behind a cog: 16 themes, a desk color of its own, start with Windows, start in the tray, stay in the tray when closed
- Key travel is only read while a screen shows it, and mouse movement only where the mouse is shown
- Cheaper light previews, travel graph and report-rate meter
- New icon, and Task Manager shows "Peripheral Hub"

## 0.8.1 (2026-12-22)

- The Lycan is shown in black, with a color picker on the mouse screen

## 0.8.0 (2026-12-22)

- Photos of the connected devices, fetched from their makers' websites, and a new look

## 0.7.1 (2026-12-22)

- The hub no longer downloads Electron's spell-check dictionary from Google

## 0.7.0 (2026-12-22)

- Live key travel, keyboards and mice of other brands, and many more settings for both devices
- Fixed: an actuation point of 4.0 mm was stored as an invalid value
