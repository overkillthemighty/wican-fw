# WiCAN firmware, `volt-build` fork

This is an unofficial fork of [MeatPi's WiCAN firmware](https://github.com/meatpiHQ/wican-fw) for the **WiCAN PRO**. It is MeatPi's v6 firmware with extra features, built and tested for one owner's car (a 2012 Chevrolet Volt) and published so others can use it or borrow from it.

**It is not supported by MeatPi.** Please don't take questions about this fork to MeatPi; [open an issue here](https://github.com/overkillthemighty/wican-fw/issues) instead. For the device itself, its standard features and MeatPi's own releases, see:

- [MeatPi's wican-fw repository](https://github.com/meatpiHQ/wican-fw) and its [documentation](https://meatpihq.github.io/wican-fw/)
- [MeatPi's Discord server](https://discord.com/invite/2hpHVDmyfw)

## Is it for you?

Use it if you have a WiCAN PRO, you don't mind test builds, and you want one of the features below. Stay on MeatPi's firmware if you want a device that just works: fork builds come out often, are tested mostly on one car, and can have rough edges.

Fork features that are useful to everyone are offered to MeatPi as pull requests. They reach the official firmware if MeatPi accepts them.

## What it adds

Everything in MeatPi's v6 firmware works as before. On top of that:

### Add-ons
- **Small programs you install on the device.** An add-on is a Berry script with a manifest, in its own folder under `/data/addons/`. It can react to events, provide actions for your rules, and read and publish values.
- **Nothing is allowed unless the add-on asks for it.** Its manifest lists the permissions it needs, for example writing to the data logger or to its own folder on the SD card. Passwords and other secrets are never readable.
- **An Add-ons page** in the web interface lists what is installed. From there you can:
  - uninstall an add-on, and choose whether to keep its settings for later or delete them;
  - disable an add-on without uninstalling it, and enable it again later;
  - delete settings left behind by an add-on you removed.
- **An add-on that keeps crashing is switched off by itself.** After 3 crashes in a row it is disabled, and the Add-ons page shows why. To change how many crashes it takes, or to turn this off, go to **All Settings > Add-ons** and set **Disable an add-on after this many crashes in a row** (0 = never).

### Safer recovery
- **Recovery mode.** If the device crashes soon after starting, it holds the add-ons at the next start. After a second crash it holds your rules too. Only a third crash parks it asleep, and it tries again after 30 minutes.
- **Ways out without the web page:** clear recovery mode from the console, or put a file named `wican_recovery` on the SD card.
- **One broken rule no longer wipes your rules.** If a rule names something that is gone (an add-on you removed, say), that rule loads switched off with the reason shown, and the rest keep working.

### Status LED
- **A Status LED page** to choose what the LED shows (connected, ready, a pairing window and more), each with its own colour and brightness.

### Home Assistant
- **Values that disappear show as unknown**, instead of keeping their last number forever.
- **Each push says whether it is complete**, so Home Assistant can tell a value that is gone from one that did not change. This needs a matching update of the WiCAN integration for Home Assistant, which is on its way.

### Scripts and the car
- **Scripts can publish named values**, with a unit and an expiry time. They appear in Home Assistant, in rules and in the data logger like any other value.
- **A transmit log** on the SD card records every frame the device sends to the car, so you can check afterwards exactly what was sent and when. It does not grow forever: each start of the device begins a new set of files in `/sd/txlog/`, a new file starts every 768 KB, and the oldest files are deleted once there are more than 60, so it never takes more than about 45 MB of the card.
- **Sending frames to the car can wait for the answer:** `can.send` can listen on a bus for up to 5 seconds after the last frame and report what came back.

### Meshtastic (experimental)
- **Control and telemetry over LoRa** when the car has no Wi-Fi, through a stock Meshtastic radio plugged into the WiCAN's USB port. Commands are authenticated, and a Home Assistant blueprint turns the telemetry into sensors.
- It is research-grade. Read [MESH_LINK.md](MESH_LINK.md) before relying on it for anything that moves a car.

## Installing

You need a WiCAN PRO running MeatPi's v6 firmware.

The first fork release is installed once by hand, because MeatPi's firmware does not know the fork's signing key. After that, the device updates itself from the fork.

1. Download the newest `wican-fw_obd_pro_v<version>.bin` from this fork's [releases](https://github.com/overkillthemighty/wican-fw/releases).
2. In the WiCAN's web interface, open **System → Firmware update**, select **Show advanced** and switch **Developer mode** on. It lets the device install a file that MeatPi did not sign.
3. Install the downloaded file with the manual update on the same page.
4. When the device has restarted, open **System → Firmware update** again, select **Show advanced**, and:
   - set **Release list address** to `https://raw.githubusercontent.com/overkillthemighty/meatpi-devices/main/`;
   - set **Release channel** to **Alfa** (fork releases are only published there);
   - switch **Developer mode** off.
5. Save. From now on the device offers fork releases like any other update, and installs only releases signed by MeatPi or by the fork.

### Going back to MeatPi's firmware

On **System → Firmware update** (Show advanced), set **Release list address** back to `https://raw.githubusercontent.com/meatpiHQ/meatpi-devices/main/`, choose the channel you want, save, and install an official release. The fork trusts MeatPi's signing key, so no extra step is needed.

MeatPi's firmware ignores the settings of fork-only features (add-ons, the Status LED page, Meshtastic).

## Versions

A fork version is MeatPi's version followed by a two-digit fork build number. For example, `6.0.0-beta.1909` is MeatPi's `6.0.0-beta.19` with fork build 09. Every release has notes in [release-notes/](release-notes/).

## More detail

- [FORK.md](FORK.md): repositories, branches, signing and building, for developers.
- [MESH_LINK.md](MESH_LINK.md): the Meshtastic link.
- [components/HTTP_API.md](components/HTTP_API.md): the web API, including the fork's additions.
- [TESTING.md](TESTING.md): how the firmware is tested.

## License

The same as MeatPi's firmware: see [LICENSE](LICENSE).
