# WiCAN + Meshtastic (mesh_link)

This fork lets a **WiCAN Pro** talk over a **Meshtastic** LoRa mesh, through a
stock Meshtastic radio plugged into the WiCAN's USB port. With it you can:

- **send commands to the car** as Meshtastic direct messages (`STATUS`,
  `LOCK 1796871725`, ...), from your phone's Meshtastic app or from Home
  Assistant; only radios you trust, proven by their encryption key, are
  obeyed;
- **get the car's data in Home Assistant when it is away from Wi-Fi**: up to
  about 30 values (charge, fuel, temperatures, tire pressures, ...) in one
  small packet every couple of minutes, filling the same sensors the Wi-Fi
  connection fills.

The radio keeps its stock Meshtastic firmware, so you update it the normal
way. Everything else is in the WiCAN firmware.

> **Status: research.** This is a personal fork, not MeatPi firmware and not
> supported by MeatPi. It is based on WiCAN firmware 6.0.0-beta.17. Use it
> at your own risk, and keep a way back (below).

---

## What you need

- A **WiCAN Pro** already running **v6 firmware** (6.0.0-beta.x). Do not
  flash this from v4 or v5 firmware: update to an official v6 release first.
- A **Meshtastic radio with USB**, on **Meshtastic firmware 2.8 or newer**.
  Tested: Heltec LoRa 32 V3 (its CP2102 USB chip is supported). Radios that
  show up as a standard USB serial (CDC-ACM) device should work too.
- A **USB cable that carries data** (many USB-C cables only charge).
- For Home Assistant: the **Meshtastic integration**, connected to a second
  Meshtastic radio at home on the same mesh, and the **WiCAN integration**
  if you want its sensors filled.
- Every radio involved (the car's, your phone's, Home Assistant's) on
  Meshtastic **2.8.x**, so direct messages are PKI-encrypted.

---

## 1. Flash the firmware

1. Download `wican-fw_obd_pro-…-meshlink.bin` from this fork's
   **Releases** page. Check its SHA-256 against the one in the release
   notes.
2. Open the WiCAN's web page and go to **System → Firmware**.
3. In the update settings, switch on **Developer mode**. Official MeatPi
   firmware only installs files MeatPi signed; this build is not signed by
   MeatPi, so without Developer mode it is refused with "this firmware is
   not signed by MeatPi".
4. Under the manual update, pick the `.bin` file and install it. The
   WiCAN restarts; your settings are kept.
5. Check **About** (or `GET /api/status`): the version ends in
   `-meshlink…`.

**Going back:** install an official release the same way (official files
are signed, so they are always accepted). A factory reset switches
Developer mode off again.

---

## 2. Set up the Meshtastic radio

Do this with the Meshtastic app **before** plugging the radio into the
WiCAN (afterwards the WiCAN is the radio's only app connection).

1. Update it to Meshtastic **2.8.x**, set your region and the channel your
   other radios use.
2. Recommended settings for a radio that lives on the WiCAN (the WiCAN
   warns about each one it finds; see step 5):
   - **Bluetooth off.** A phone paired over Bluetooth could control the
     radio and would compete with the WiCAN for incoming messages.
   - **Wi-Fi off, MQTT off.**
   - **No Store & Forward server.** A server keeps incoming text messages
     and never passes them on to the WiCAN.
   - **No legacy admin channel.**
   - Role **CLIENT**, rebroadcast mode **ALL** (or CORE_PORTNUMS_ONLY);
     power saving off.
   - Hop limit to taste (the WiCAN can also set it per packet).
3. **Back up the radio's private key** (Security settings). If the radio is
   ever wiped and gets a new key, every radio that trusted the old one will
   refuse it until you clear it from their node lists.
4. Make sure the radios that will talk to each other **know each other's
   keys**: they must have heard each other's node info (send one direct
   message each way, or check that each shows up in the other's node list
   with a key).
5. Plug the radio into the WiCAN's USB port.

---

## 3. Configure the WiCAN

Open **All Settings** (in the menu) → **Meshtastic radio**. Every field has a
description; the important ones:

| Setting | What to put |
|---|---|
| Use a Meshtastic radio on the USB port | On |
| Trusted senders | One entry per radio that may send commands or receive telemetry: a short **name** (e.g. `phone`, `ha`), its **node** id (`!1a2b3c9c`) and its **key** |
| Require PKI | On (recommended) |
| Commands that need no time | e.g. `STATUS,HELP,REPORT` |
| Other allowed commands | e.g. `ECHO,LOCK,UNLOCK` (these need the time, see below) |
| Telemetry values | the values to send when off Wi-Fi, e.g. `SOC/0.1,FUEL/0.5,battery.voltage/0.01,ODOMETER/1/4` |
| Send telemetry to | the name of your Home Assistant radio, e.g. `ha` |

**Where to get a radio's key:** send the car's radio a direct message from
that radio (anything, e.g. `HELP`), then open
`http://<wican>/api/mesh`. Under `recent` you see each sender's node id and
its 64-hex-digit `key`. Copy both into **Trusted senders**.

Save, then restart the WiCAN (the settings apply at restart).

### Make commands do something

A command raises the automation event `mesh.cmd`. One rule turns every
command `WORD` into the script `mesh_WORD`, so you can have as many
commands as you like:

1. **Scripts** page: create the scripts you want, named `mesh_STATUS`,
   `mesh_HELP`, `mesh_REPORT`, `mesh_ECHO`, ... Examples are in the
   meatpi-components fork under `components/mesh_link/examples/`. A script
   answers with `mesh_reply("text")`.
2. **Rules & Events** page (or All Settings → Automation rules): add the
   rule from `examples/rule_mesh_dispatch.json`:
   on `mesh.cmd`, do `script.run` with name `mesh_${cmd}`.

### Telemetry when away from Wi-Fi

In **All Settings → Automation rules**, add a timer `mesh_report` with a
period of 120 s, and the rule from `examples/rule_mesh_report_offline.json`:
on `timer.tick` of `mesh_report`, when `${wifi.connected}` is false, do
`mesh.report`. While the car is on Wi-Fi nothing is sent over the mesh.

Optional pacing:

- **Retries when not delivered** (e.g. 3) and **Wait for delivery** (e.g.
  60 s): an unconfirmed packet is sent again with fresh values.
- **Slower pace while parked** (e.g. 900 s) with **Value that means the car
  is on** (a parameter that is above 0 while the car is on): every 2 minutes
  while driving, every 15 minutes while parked.

---

## 4. Use it

### From your phone (Meshtastic app)

Send a **direct message** to the car's radio:

- `STATUS`, `HELP`, `REPORT`: commands that need no time.
- `ECHO hello 1796871725`: every other command must **end with the current
  Unix time** (seconds since 1970, e.g. from `date +%s` or an online
  converter). The WiCAN accepts it only within a few minutes of its own
  clock, and only once, so a recorded message cannot be replayed later.

The answer comes back as a direct message. A command that was refused gets
a short reason (`LOCK refused: unknown_cmd`), unless it was too old or a
replay; messages from radios that are not trusted are ignored silently.

### From Home Assistant

**Telemetry:**

1. Add to `configuration.yaml` (once), then reload RESTful commands:

   ```yaml
   rest_command:
     wican_mesh_forward:
       url: "{{ url }}"
       method: POST
       content_type: "application/json"
       headers:
         X-Forwarded-For: "{{ device_ip }}"
       payload: "{{ body }}"
   ```

   For the webhook to be accepted, Home Assistant must trust its own
   network address as a proxy (`http: use_x_forwarded_for: true` and
   `trusted_proxies` with that address).
2. Import the blueprint `components/mesh_link/ha/wican_mesh_telemetry.yaml`
   from the meatpi-components fork (Settings → Automations & Scenes →
   Blueprints → Import, using the file's raw GitHub URL), and create an
   automation from it:
   - **WiCAN's Meshtastic node**: the car radio's node id;
   - **Report list**: an exact copy of the WiCAN's Telemetry values;
   - **Telemetry port**: the same as on the WiCAN (256);
   - **WiCAN integration webhook** (optional): the WiCAN integration's
     webhook URL, using Home Assistant's own network address (not
     `127.0.0.1`), and **WiCAN's address**: the address the integration
     knows the WiCAN by.

Every frame fires the event `wican_mesh_telemetry` with the values; with the
webhook set, the WiCAN integration's sensors update as if the car were on
Wi-Fi. A frame made from a different value list is refused, never decoded
wrong.

**Commands:** send a direct message to the car's radio with the Meshtastic
integration's send-message action, from a radio listed in Trusted senders;
for timed commands append `{{ now().timestamp() | int }}`.

---

## 5. Check that it works

`http://<wican>/api/mesh` shows the radio link:

| Field | Meaning |
|---|---|
| `state` | `ready` when the WiCAN is talking to the radio |
| `node` | the radio's node id |
| `node_fw` | the radio's Meshtastic version |
| `node_warnings` | radio settings to fix: `bluetooth_on`, `bluetooth_no_pin`, `store_forward_server`, `admin_channel`, `mqtt_on`, `wifi_on`, `power_saving`, `no_rebroadcast` |
| `recent` | the last direct messages: sender, key, command, verdict |
| `stats.accepted` / `refused` / `strangers` / `unproven` | commands taken, refused, from unknown radios, not provably from who they claim |
| `stats.reports_delivered` / `report_retries` / `reports_failed` | telemetry confirmed, resent, given up |
| `stats.pki_refused` | sends the radio refused because it has no key for the destination |

The header of the web page shows the radio as **USB: Meshtastic !xxxxxxxx ·
ready**.

---

## Troubleshooting

- **`state` stays `wait_port`:** the radio is not seen on USB. Try another
  (data) cable; check **USB** in the web page. The setting "USB GPS
  receiver" (on by default) must stay on: it runs the USB port.
- **A command gets no answer:** check `recent` in `/api/mesh`. `wrong_key`
  or `not_pki`: the key in Trusted senders does not match, or the message
  was not PKI-encrypted (both radios on 2.8.x and knowing each other's
  keys). `stale` / `replay`: the time at the end was off or reused. Nothing
  in `recent`: the message never reached the car's radio.
- **`stats.pki_refused` goes up:** the car's radio does not know the
  destination's key (for example Home Assistant's radio). Let the two
  radios exchange node info, or check that the key in Trusted senders is
  the radio's current key.
- **Telemetry not in Home Assistant:** check `stats.reports_delivered`, the
  blueprint automation's traces, and that the report list in the blueprint
  is an exact copy of the WiCAN's.

---

## Security notes

- Commands are accepted only from radios in **Trusted senders**, only as
  PKI-encrypted direct messages, and only when the sender's key matches the
  pinned key. Commands that change something need the current time and
  work once.
- Everything the WiCAN sends goes out PKI-encrypted to the destination's
  pinned key, or not at all; it never falls back to the channel key.
- Home Assistant cannot prove a telemetry packet came from the car (its
  Meshtastic events do not say whether a packet was PKI-encrypted).
  Telemetry is read-only data, never a command.
- Keep the car's radio to this one connection (Bluetooth off): another app
  connected to the radio can do anything the radio can.

---

## Building it yourself

The component lives in the meatpi-components fork, on the branch of the
same name. CMake looks for `meatpi-components` next to this repository and
clones the **upstream** one when it is missing, which has no mesh_link.
Clone the fork there first:

```sh
git clone -b mesh-link https://github.com/overkillthemighty/meatpi-components.git meatpi-components
git clone -b mesh-link https://github.com/overkillthemighty/wican-fw.git
cd wican-fw
idf.py build
```

(or point `MEATPI_COMPONENTS_PATH` at the fork's `components` folder). The
build turns on CherryUSB's CP210x driver (`CONFIG_CHERRYUSB_HOST_CP210X`).

The technical reference (every setting, the command gate, the packet
format, the host tests, and a script that checks the code against
Meshtastic's protobufs after each Meshtastic release) is
`components/mesh_link/README.md` in the meatpi-components fork.
