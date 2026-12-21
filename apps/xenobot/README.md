# Xenobot viewer

A viewer for xenobot designs and simulations, as voxels. It reads the file
formats the Levin and Bongard labs' tools use and draws them with three.js:

- a **`.vxa`** design (Voxelyze / VoxCad): a static view, one cube per
  non-empty cell, coloured by material, with a legend that says which
  materials are contractile (non-zero CTE) or ciliated (a Cilia value), and a
  colour mode for the `PhaseOffset` field when the design has one;
- a **`.history`** simulation (voxcraft-sim): playback with play/pause, a
  scrubber, a speed choice, a frame label, and a "Fit whole path" button for
  robots that walk out of the first frame's view.

Files are parsed by [`biovox-vxa`](https://github.com/bldrs-ai/biovox-vxa)
into [`@bldrs-ai/voxgrid`](https://github.com/bldrs-ai/voxgrid) data; this app
only builds instances and draws them. Everything runs in the browser, and the
files stay on your machine.

## Using it

`bun run serve`, open `http://localhost:8090/xenobot/`, then pick files or
drop them on the view. To share a demo link, pass files by URL (the host must
allow cross-origin reads, as raw.githubusercontent.com does):

```
/xenobot/?vxa=<url>&history=<url>
```

## Sample files

None are bundled: the files are the labs' work and their licence for
redistribution is unclear. Fetch them yourself:

- `.history` demos: <https://github.com/voxcraft/voxcraft-viz> (`demos/`)
- `.vxa` designs and the evolved reconfigurable organisms:
  <https://github.com/skriegman/reconfigurable_organisms> (for example
  `_voxcad/voxelyzeMain/*.vxa`)

The lab site states that their code is CC BY-NC. Treat the files the same way
unless you know better: use them for non-commercial work, with attribution.
The tests here use tiny hand-made fixtures in `fixtures/`.

## Notes

- **Axes.** The simulation is z-up, three.js is y-up. The scene root is
  turned -90 degrees about x so z is up on screen. The root is also scaled to
  the object's size, so millimetre and metre scales both fill the view.
- **Colour.** File colours are sRGB display values (voxgrid says so). They
  are converted with `Color.setRGB(r, g, b, SRGBColorSpace)`, so what is on
  screen matches the colours in VoxCad. Alpha is ignored: cubes are opaque.
- **Playback timing.** Frames are placed by their `Time` value, not the step
  number. At 1x, one second of sim time takes one second. It stops at the
  last frame; Play again restarts.
- **Voxel size.** A frame record's box is its per-axis scale times
  `voxel_size`, rotated by its quaternion about the voxel position, so
  stretched and tilted voxels are drawn as such.
- **Local signal.** The history format carries a per-voxel signal as the last
  field, and the app has a heat map for it, but `biovox-vxa` does not yet
  return it, so that colour mode stays disabled until it does.
- **Compression.** `.vxa` files saved with `Compression="ZLIB"` are not read
  yet (biovox-vxa rejects them); re-save as ASCII_READABLE or BASE64.
- **Rendering.** On demand: a frame is drawn only when the camera, the data
  or the playhead changes.
