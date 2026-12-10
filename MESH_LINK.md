# mesh_link: a Meshtastic radio on the WiCAN's USB port (research branch)

This branch wires the `mesh_link` component into the firmware. A stock
Meshtastic node on the WiCAN Pro's USB port becomes the device's radio:

- authenticated text commands (PKI DMs from an allow-list with pinned keys,
  a time window and replay protection), run as scripts by one rule;
- a telemetry frame (many values in one packet) for when Wi-Fi is down,
  decoded in Home Assistant by a blueprint.

It is a research branch, not an upstream pull request.

## Building

The component lives in the meatpi-components fork, on the branch of the
same name. CMake looks for `meatpi-components` next to this repository and
clones the upstream one when it is missing, which has no `mesh_link`. Clone
the fork there first:

```sh
git clone -b mesh-link https://github.com/overkillthemighty/meatpi-components.git ../meatpi-components
git clone -b mesh-link https://github.com/overkillthemighty/wican-fw.git
```

or point `MEATPI_COMPONENTS_PATH` at its `components` folder. The build
also turns on CherryUSB's CP210x driver (`CONFIG_CHERRYUSB_HOST_CP210X`),
for radios with a CP2102 USB bridge such as the Heltec LoRa 32 V3.

## Documentation

`components/mesh_link/README.md` in the meatpi-components fork covers the
settings, the command gate, the telemetry frame, the recommended node
setup, the Home Assistant blueprint (`components/mesh_link/ha/`) and the
contract check against Meshtastic's protobufs (`tools/`).
