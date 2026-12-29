# Monket — Canopy Run

Monket is an original canopy-climbing adventure with a native standalone Quest/OpenXR build and a browser-based WebXR version. Grip glowing vines, pull yourself between floating gardens, gather six Sunseeds, and reach the Moonbloom nest. Its dusk-lit sky, color-shifting islands, waterfalls, collectibles, and effects are original and procedurally generated.

## Quest APK

The Android project is in `quest/`. GitHub Actions exports a debug-signed, arm64 APK for standalone Quest headsets when run manually or when a `quest-v*` tag is pushed. A tagged build is attached to its GitHub Release; a manual run exposes the APK under its workflow run's **Artifacts**.

The APK is intended for sideloading (for example, with Meta Quest Developer Hub). It is not a Play Store-signed release. To build locally, install Godot 4.8, its Android export templates, Java 17, and the Android SDK, then install the [Godot OpenXR Vendors addon](https://github.com/GodotVR/godot_openxr_vendors/releases/tag/5.2.1-stable) into `quest/addons/godotopenxrvendors`. Open `quest/project.godot`, install the Android build template from Godot's Project menu, and export the **Quest** preset.

The Quest version has a desktop preview for development. In VR, point either controller at a glowing vine and squeeze grip to hold it; move your hand to pull, then release to launch. Gather all six Sunseeds and reach the Moonbloom gate. Checkpoints activate as you land on each island.

## Run it

Requirements: Node.js 18+ and npm.

```sh
npm install
npm run dev
```

Open the printed local URL in a WebXR-capable browser. For a headset, serve the game from a secure context: `localhost` works when the browser is running on the headset-connected computer; for a separate headset, use HTTPS on a network-reachable host. Select **ENTER VR** to start an immersive session. `npm run build` creates the production site in `dist/`; `npm run preview` serves that build locally.

## Play

- **VR:** squeeze either controller near a glowing vine to grab; move your hand to pull the canopy, then release to launch. Use the left thumbstick to steer and the right thumbstick to snap-turn.
- **Desktop:** WASD or arrow keys to steer, mouse to look, Space to jump or climb while gripping, Shift to descend while gripping, and E near a glowing vine to grab and pull. Click to capture the mouse.
- Collect all six floating Sunseeds, then approach the bright ring on the final island. Land on an island to set a checkpoint.

The browser version is built with Three.js and Vite; the Quest version uses Godot 4.8 and OpenXR. All scene geometry and effects are original and procedural.
