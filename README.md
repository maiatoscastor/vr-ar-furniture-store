# VR & AR Furniture Store

A furniture store that runs in the browser. The customer walks along a route through a 3D store, opens any
piece in a real 360° room, and then sees it at real size at home with the iPhone camera.

Assignment for *Interaction and User Experience*, Master's in Informatics Engineering, ESTG-IPVC, 2026/2027.
Built with [A-Frame](https://aframe.io) 1.8.

## Use cases

1. **Visit the store (VR).** Walk from room to room along the route, look around by moving the phone, and tap the furniture.
2. **Try a piece in a real room (VR, 360° photo).** Turn it, and compare how it looks in three different rooms.
3. **Take a break in the forest (VR, 360° video).** The screen behind the lounge chair opens a video of a waterfall. Look around in it, with the sound of the water.
4. **See it at home (AR).** Place the piece on the floor at real size and check that it fits.
5. **Buy it.** Add it to the cart (also from inside AR) and finish a simulated payment.

## Run it

```bash
python3 tools/serve.py
```

Then open http://localhost:8123. The motion sensors of a phone only work over HTTPS (or on localhost).

## Interaction

| Input | What it does |
|---|---|
| Motion sensors (gyroscope) | Look around the store, the 360° rooms and the 360° video |
| Touch | Tap furniture, drag to turn it, walk with the buttons or the store map |
| Voice | Walk, open and turn furniture, change the room, watch the 360° video, add to the cart. "Help" lists all the commands |
| Camera | AR at real size, with the AR viewer of the phone |

Voice works in every browser with a microphone. The recogniser (Vosk) runs on the device, so nothing that is
said is sent to a server. Its English model is downloaded the first time that voice is turned on (28 MB).

Sound: quiet music, a clock that is heard from its place in the dining room, the water of the 360° video, footsteps, and short signals that
confirm an action. An iPhone in silent mode does not play it.

[docs/ui-guidelines.md](docs/ui-guidelines.md) lists the VR and AR interface guidelines and how the store follows them.

Browsers on iPhone do not support AR through WebXR, so the store opens the AR viewer that the phone already has.
It needs no printed marker.

| Device | AR viewer |
|---|---|
| iPhone, iPad | AR Quick Look, part of iOS |
| Android | Scene Viewer, part of the Google app |
| Computer | None: a QR code opens the same product on the phone |

## Code

| Path | Content |
|---|---|
| `index.html`, `css/` | Page, panels and 3D scene |
| `js/catalog.js` | Products, prices, sizes and 360° rooms |
| `js/store-layout.js` | Floor plan: walls, route, stops and where everything stands |
| `js/store.js` | Builds the 3D store from the floor plan |
| `js/components.js` | A-Frame components: models, price tags, measurements, shadows, 360° photo, walking |
| `js/commands.js` | Voice commands: what can be said and what it means |
| `js/voice.js`, `js/voice-worker.js`, `js/voice-capture.js` | Microphone and speech recognition |
| `js/sounds.js` | Music, clock, footsteps and signals, with the A-Frame sound component |
| `js/ar.js`, `js/cart.js` | AR view and shopping cart |
| `js/app.js` | Connects the scene with the buttons and panels |
| `tools/make_usdz.py` | Converts a `.glb` model into the `.usdz` file that iPhones need for AR |

## Credits

- 360° video and sound of the water: Bernard Ladenthin, [Ess-Na-Crub Waterfall](https://commons.wikimedia.org/wiki/File:20180407_132600_Ess-Na-Crub_Waterfall.webm), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: converted to MP4 at 30 frames per second, and the end fades into the start so that it repeats without a cut.
- 3D models, floor textures and 360° photos: [Poly Haven](https://polyhaven.com), CC0. The dining table was scaled to 76%.
- [A-Frame](https://github.com/aframevr/aframe) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT licence.
- Speech recognition: [Vosk](https://alphacephei.com/vosk/) through [vosk-browser](https://github.com/ccoreilly/vosk-browser), Apache License 2.0.
  Model `vosk-model-small-en-us-0.15`, changed: the general language model was removed, because the store only listens for its own commands.
- Music: Erik Satie, *Gymnopédie No. 1*, played by Robin Alciatore ([Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg)), public domain. Shortened.
- Footsteps and coins: Kenney, [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects), CC0. The clock and the signals were generated for this project.
- Products and prices are fictional.
