# This fork: what lives where

This is a personal fork of MeatPi's WiCAN firmware, maintained for one owner's use (a 2012 Chevrolet Volt). It is published so others can use or borrow from it. It is **not supported by MeatPi**. Pieces that are useful to everyone are offered upstream as pull requests.

## The repositories

```
           MeatPi (upstream)                          this fork
  ┌────────────────────────────────┐      ┌──────────────────────────────────────┐
  │ meatpiHQ/wican-fw   (dev-v6)   │─────▶│ overkillthemighty/wican-fw           │
  │   firmware app, main/, docs    │      │   branch volt-build   ◀── build here │
  └────────────────────────────────┘      └──────────────────────────────────────┘
  ┌────────────────────────────────┐      ┌──────────────────────────────────────┐
  │ meatpiHQ/meatpi-components     │─────▶│ overkillthemighty/meatpi-components  │
  │   (main) the components        │      │   branch volt-build                  │
  └────────────────────────────────┘      └──────────────────────────────────────┘
  ┌────────────────────────────────┐      ┌──────────────────────────────────────┐
  │ meatpiHQ/meatpi-devices (main) │─────▶│ overkillthemighty/meatpi-devices     │
  │   MeatPi's release list        │      │   (main) THIS fork's release list    │
  └────────────────────────────────┘      └──────────────────────────────────────┘
```

| Repository | Branch | What it is |
|---|---|---|
| [overkillthemighty/wican-fw](https://github.com/overkillthemighty/wican-fw/tree/volt-build) | **`volt-build`** | The firmware application (`main/`, build config, release notes, this file). Build from here. |
| [overkillthemighty/meatpi-components](https://github.com/overkillthemighty/meatpi-components/tree/volt-build) | **`volt-build`** | The components the firmware is made of. It must be checked out next to `wican-fw`, on the same branch name. |
| [overkillthemighty/meatpi-devices](https://github.com/overkillthemighty/meatpi-devices) | `main` | The **release list** a WiCAN reads to offer updates (`wican_pro/firmware/manifest.json`), and the signed release images as GitHub release assets. |

The two code repos always go together: `volt-build` in `wican-fw` builds with `volt-build` in `meatpi-components`.

**Old branches.** `mesh-link` and `mesh-link-2` held an earlier, Meshtastic-only version. They are abandoned and kept only for history. Everything in them is in `volt-build`.

## What this fork adds to MeatPi's firmware
- **Status providers and the Status LED page.** Offered upstream.
- **Meshtastic over USB** (`components/mesh_link`, user guide [MESH_LINK.md](MESH_LINK.md)): authenticated commands from the mesh, telemetry over LoRa.
- **Runtime add-ons** (`components/addon_manager`): Berry add-ons from `/data/addons`, with permissions (default deny; secrets are never readable), helpers and USB serial access. Add-ons and the Meshtastic link own the USB port the same way, one owner at a time (`usb_acm_cli`'s serial claim, CDC-ACM and CP210x alike).
  - The **Add-ons page** lists them. An add-on can be **uninstalled** (its settings kept or deleted), **disabled** and **enabled** again (a flag file in its folder; it takes effect after a restart), and saved settings left by a removed add-on can be deleted. API: `GET /api/addons`, `DELETE /api/addons/<id>`, `POST /api/addons/<id>/disable` and `/enable` (see `components/HTTP_API.md`).
  - An add-on that crashes `auto_disable_crashes` times in a row (setting in the `addons` section, default 3, 0 = never) is **disabled by the engine** until someone enables it. Disable, enable, automatic disable and uninstall are written to the security log.
  - **Scripts can publish named values** (with a unit and an expiry) that appear in rules, Home Assistant and the logger like any other value.
- **Recovery mode** (`components/restart_tracker`, "Recovery mode"): after one quick crash the add-ons are held, after two the rules too, and only a third parks; the park retries after 30 minutes in that mode. Off switches without the web: `restart_tracker --recovery-hold` on the console, or a file `/sd/wican_recovery` on the card. `GET /api/recovery`, `POST /api/recovery/clear`.
- **Rules survive a stale name.** At start, a rule that names an action or event that no longer exists (an add-on that was removed or disabled) loads switched off, with its reason in `GET /api/events/rules` (`problem`). The other rules load. Upstream failed the whole set and saved the defaults over it.
- **Home Assistant push** (`components/ha_webhooks`): a value that is gone is sent as `null` (shown as unknown) instead of keeping its last number, and every push carries a `snapshot` flag (true for the whole state, false for changed values only). The WiCAN integration for Home Assistant needs a matching update to use the flag.
- **Berry builtin names** (`components/berry`, PROVENANCE.md item 6): a script that defines or assigns a global with a builtin's name (`def open()`, `print = nil`) gets its own global; upstream wrote into the const builtin table in flash, which reset the chip.
- **Car-side changes:**
  - a transmit log on the SD card;
  - the OBD chip listening on a second bus while it is not polling (`park_listen`, `park_bus`);
  - `can.send` `listen_ms` / `wait_ms`.
- **Its own release key and release list** (below).

Upstream changes are taken in by rebasing onto MeatPi's branches. Rewritten history always goes to a new branch name; nothing is force-pushed.

## Versions
Fork versions follow MeatPi's version, then a two-digit fork build:

- `6.0.0-beta.1701` = MeatPi's `6.0.0-beta.17`, fork build 01.
- After the next rebase onto MeatPi's `beta.18`, the fork continues at `beta.1801`.

Every fork version sorts above the MeatPi release it is based on and below MeatPi's next one.

## Updates and signing
- Fork releases are **signed with the fork's own key**. Its public digest is `31a7925eca018be5e1b9dc7f26499e29c3069755b28839514964d4011dfa2399`, and it is listed in `main/main_fw_keys.c` next to MeatPi's release key. Both are trusted, so an official MeatPi release still installs.
- **Fork releases are published on the `alfa` channel only.** A device set to Stable or Beta never sees them.
- **To get this fork's updates on a WiCAN PRO** (all of it on **System → Firmware update**, with **Show advanced** selected):
  1. Install the first fork release once by hand: switch **Developer mode** on and use the manual update. Firmware older than the fork does not know the fork's key.
  2. Set **Release list address** to `https://raw.githubusercontent.com/overkillthemighty/meatpi-devices/main/` and **Release channel** to **Alfa**.
  3. Switch **Developer mode** off and save. Later fork releases install signed.
- **To go back to MeatPi:** set **Release list address** back to `https://raw.githubusercontent.com/meatpiHQ/meatpi-devices/main/`, choose the channel you want (Stable, for example), save, then install an official release.

## Building
```sh
git clone -b volt-build https://github.com/overkillthemighty/meatpi-components.git meatpi-components
git clone -b volt-build https://github.com/overkillthemighty/wican-fw.git
cd wican-fw
idf.py build
```
CMake finds `meatpi-components` next to `wican-fw`; `MEATPI_COMPONENTS_PATH` can point elsewhere. Releases are published with `tools/release.py` (see `tools/release.json`). Only the key holder can sign them.
