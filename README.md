# frame-fit

A section for Shopify themes that lets shoppers try glasses on their own face, with the camera or a photo. Each frame is drawn as wide as it really is, so a 129 mm frame looks smaller than a 140 mm one.

**[Try the demo](https://shakaibarsalan.github.io/frame-fit/)** (there is a sample face if you don't want to use your camera)

<img src="demo/result.jpg" width="300" alt="The sample face wearing black square sunglasses">

- **The picture stays on the device.** There is no server behind it, and nothing is uploaded. A test watches every request the page makes.
- **It loads when it is used.** The product page only gets a small script (16 KB). The face finder, about 7.5 MB, is fetched after the shopper picks the camera or a photo, and the browser keeps it for next time.
- **It says something useful about the size.** It compares the distance between the shopper's eyes with the numbers printed inside the frame and says if the frame is a good size, wide or narrow.
- **Shoppers can switch between frames** and save or share the picture.

## Add it to a theme

1. In Shopify, open **Online Store → Themes → Edit code** and add the four files from [`theme`](theme): `sections/frame-fit.liquid`, `snippets/frame-fit-frame.liquid`, `assets/frame-fit.js` and `assets/frame-fit.css`. (`locales` is only there for Theme Check.)
2. Under **Settings → Custom data → Products**, add two metafields:

   | Name and key | Type | What goes in |
   |---|---|---|
   | `custom.tryon_image` | File (image) | The frame from the front, on a transparent background, cut to its edges |
   | `custom.frame_size` | Single line text | The numbers printed inside the frame, such as `52-18-140` |

   The second one is not needed for products that already have the size in their description, as in "Size: 52□18". If you know the total width of a frame, put it in a third one, `custom.frame_width` (decimal, in mm). Otherwise it is worked out from the two lenses, the bridge and 5 mm for the rim on each side.
3. In the theme editor, open a product page and add the section **Glasses try-on**. Pick a collection there if shoppers should be able to switch to other frames.

A product without a try-on picture shows nothing, so you can start with a few.

## How it gets the size right

A photo has no scale, but a face does: the coloured part of the eye (the iris) is about 11.7 mm wide in nearly every adult. [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) finds 478 points on the face, the edges of the iris among them, and from there it is plain geometry:

1. **Scale:** the width of the iris in pixels gives the pixels per millimetre.
2. **Place:** the frame is centred on the bridge of the nose, on the line through both eyes, and tilted with the head.
3. **Turn:** when the head turns, the bridge of the nose moves away from the middle between the temples. That gives the angle, and the frame is drawn narrower by the same amount. Past about 25 degrees it asks the shopper to look straight ahead.
4. **Steady:** with the camera on, the iris is only a few pixels wide and the scale would jitter. The distance between a person's eyes doesn't change, so the middle of the last 45 readings is used.

The size advice follows a rule of thumb from opticians: the eyes should sit near the middle of the lenses or a little towards the nose. It helps to choose a frame. It is not a measurement for making lenses.

## Use it outside Shopify

The section is a thin wrapper around a custom element, so it works on any page:

```html
<link rel="stylesheet" href="frame-fit.css">
<frame-fit class="frame-fit">
  <button type="button" class="frame-fit__button" data-open>See it on you</button>
  <script type="application/json" data-frames>
    [{ "name": "Square", "image": "square.png", "size": "52-18-145" }]
  </script>
</frame-fit>
<script type="module" src="frame-fit.js"></script>
```

All texts can be replaced with a second JSON block, `data-text`, for a shop in another language. The names are at the top of [`frame-fit.js`](theme/assets/frame-fit.js).

## Work on it

```bash
npm install
npm start          # the demo page on http://localhost:4173
npm test           # the geometry, the Liquid, then the demo page in Chrome with the sample face
npm run check      # Shopify's Theme Check on the section
```

The browser test measures the drawn frame and compares it with its real width, starts the camera and checks that it is off again after closing. All of this runs on every push.

The sample face is computer-made, not a real person. The four frames are drawings of my own, in millimetres.

## License

[MIT](LICENSE)
