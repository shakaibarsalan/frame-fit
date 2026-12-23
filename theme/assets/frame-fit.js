/**
 * frame-fit: glasses on the shopper's own face, in their real size.
 * Everything runs in the browser. The camera picture or photo is never uploaded.
 */

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/** The coloured part of the eye is about 11.7 mm wide in nearly every adult, so every face photo contains a ruler. */
export const IRIS_MM = 11.7;
/** What the rim and hinge add on each side of a lens, when the shop gives no total width. */
export const RIM_MM = 5;
/** Past this turn of the head (in radians) a flat picture of a frame stops looking right. */
export const MAX_TURN = 0.45;

const TEXT = {
  title: 'See it on you',
  intro: 'Use your camera or a photo. Your picture stays on this device.',
  camera: 'Use camera',
  photo: 'Use a photo',
  sample: 'Try a sample face',
  save: 'Save picture',
  close: 'Close',
  frames: 'Frames',
  loading: 'Getting ready. The first time takes a few seconds.',
  noCamera: 'The camera is not available. You can use a photo instead.',
  noFace: 'No face found. Face the camera in good light, or use another photo.',
  straight: 'Please look straight at the camera.',
  failed: 'This could not be loaded. Check your connection and try again.',
  good: 'Good size for you: your eyes sit near the middle of the lenses.',
  wide: 'This frame is wide for you: your eyes sit close to the nose side of the lenses.',
  narrow: 'This frame is narrow for you: your eyes sit close to the outer side of the lenses.',
};

/* ---------- The sums. No browser needed: see test/fit.test.js ---------- */

const clampShare = (value) => Math.min(1, Math.max(0, value));
const between = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

/** Reads the numbers printed inside every frame: "52-18-140", "52□18 140" or "52/18". */
export function readSize(text) {
  const [lens, bridge] = (String(text ?? '').match(/\d+(\.\d+)?/g) ?? []).map(Number);
  if (!(lens >= 30 && lens <= 75 && bridge >= 8 && bridge <= 35)) return null;
  return { lens, bridge, centres: lens + bridge, width: 2 * lens + bridge + 2 * RIM_MM };
}

/** Turns the face points of one picture into what is needed to place a frame. */
export function measure(points, width, height) {
  const at = (n) => ({ x: points[n].x * width, y: points[n].y * height });
  // A selfie can be mirrored, so take both eyes as they lie in the picture, left to right.
  const [a, b] = [at(468), at(473)].sort((p, q) => p.x - q.x);
  const [t1, t2] = [at(127), at(356)].sort((p, q) => p.x - q.x);
  const iris = (between(at(469), at(471)) + between(at(474), at(476))) / 2;
  const roll = Math.atan2(b.y - a.y, b.x - a.x);
  const along = (p) => (p.x - a.x) * Math.cos(roll) + (p.y - a.y) * Math.sin(roll);

  // The bridge of the nose stands about half a face width in front of the temples. When the head
  // turns, it moves away from the middle between them, and that gives the turn.
  const nose = along(at(168));
  const share = (nose - along(t1)) / (along(t2) - along(t1));
  const turn = Math.atan(2 * clampShare(share) - 1);

  return {
    centre: { x: a.x + nose * Math.cos(roll), y: a.y + nose * Math.sin(roll) },
    roll,
    turn,
    pxPerMm: iris / IRIS_MM,
    pupils: (between(a, b) / iris) * IRIS_MM / Math.cos(turn),
  };
}

/** Where the picture of the frame goes: its centre on the nose, its size in pixels, its angle. */
export function place(face, frame) {
  const full = frame.width * face.pxPerMm;
  return {
    x: face.centre.x,
    y: face.centre.y,
    angle: face.roll,
    width: full * Math.cos(face.turn),
    height: full * frame.ratio,
    eyeLine: frame.eyeLine,
  };
}

/** Opticians look for eyes near the middle of the lenses, or a little towards the nose. */
export function judge(pupils, size) {
  const gap = size.centres - pupils;
  if (gap < -3) return 'narrow';
  return gap > 12 ? 'wide' : 'good';
}

/** The part of a picture to keep, so that a small face in a big photo still fills the view. */
export function cropToFace(points, width, height, ratio = 4 / 5) {
  const xs = points.map((p) => p.x * width);
  const ys = points.map((p) => p.y * height);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const w = Math.min(width, height * ratio, Math.max((right - left) * 2, (bottom - top) * 1.7 * ratio));
  const h = w / ratio;
  const keep = (middle, size, limit) => Math.min(Math.max(0, middle - size / 2), limit - size);
  return { x: keep((left + right) / 2, w, width), y: keep((top + bottom) / 2, h, height), w, h };
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const ease = (from, to, share = 0.5) =>
  from ? Object.fromEntries(Object.keys(to).map((k) => [k, from[k] + (to[k] - from[k]) * share])) : to;

/* ---------- The face finder, loaded only after the shopper presses a button ---------- */

let finder;
function loadFinder() {
  finder ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import(`${VISION}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
    const start = (delegate) =>
      FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'IMAGE',
        numFaces: 1,
      });
    return start('GPU').catch(() => start('CPU'));
  })().catch((error) => {
    finder = undefined; // so that the next press tries again
    throw error;
  });
  return finder;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${src}`));
    image.src = src;
  });
}

/* ---------- <frame-fit> ---------- */

export class FrameFit extends (globalThis.HTMLElement ?? Object) {
  connectedCallback() {
    if (this.dialog) return;
    const read = (name) => JSON.parse(this.querySelector(`[data-${name}]`)?.textContent || 'null');
    this.text = { ...TEXT, ...read('text') };
    this.frames = (read('frames') ?? []).map((frame) => {
      const size = readSize(frame.size);
      return { ...frame, size, width: Number(frame.width) || size?.width || 140, eyeLine: Number(frame.eyeLine) || 0.42 };
    });
    this.chosen = 0;
    this.seen = [];
    this.build();
    this.querySelector('[data-open]')?.addEventListener('click', () => this.open());
  }

  disconnectedCallback() {
    this.stopCamera();
  }

  build() {
    const button = (action, label, extra = '') =>
      `<button type="button" class="frame-fit__button ${extra}" data-do="${action}"></button>`.replace('></', `>${label}</`);
    const dialog = document.createElement('dialog');
    dialog.className = 'frame-fit__dialog';
    dialog.innerHTML = `
      <div class="frame-fit__top"><h2></h2><button type="button" class="frame-fit__x" data-do="close">&times;</button></div>
      <div class="frame-fit__stage"><canvas width="800" height="1000" hidden></canvas><p class="frame-fit__intro"></p></div>
      <p class="frame-fit__status" role="status"></p>
      <div class="frame-fit__frames" role="group"></div>
      <div class="frame-fit__actions">
        ${button('camera', '', 'frame-fit__button--main')}${button('photo', '')}${button('sample', '')}${button('save', '')}
      </div>
      <input type="file" accept="image/*" hidden>`;
    const label = (action) => dialog.querySelector(`[data-do="${action}"]`);
    for (const action of ['camera', 'photo', 'sample', 'save']) label(action).textContent = this.text[action];
    dialog.querySelector('h2').textContent = this.text.title;
    dialog.querySelector('.frame-fit__intro').textContent = this.text.intro;
    dialog.querySelector('.frame-fit__x').setAttribute('aria-label', this.text.close);
    dialog.setAttribute('aria-label', this.text.title);
    label('sample').hidden = !this.dataset.sample;
    label('save').hidden = true;

    const list = dialog.querySelector('.frame-fit__frames');
    list.setAttribute('aria-label', this.text.frames);
    list.hidden = this.frames.length < 2;
    this.frames.forEach((frame, index) => {
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'frame-fit__frame';
      pick.setAttribute('aria-pressed', String(index === this.chosen));
      const image = document.createElement('img');
      Object.assign(image, { src: frame.image, alt: '', loading: 'lazy' });
      const name = document.createElement('span');
      name.textContent = frame.name;
      pick.append(image, name);
      pick.addEventListener('click', () => this.choose(index));
      list.append(pick);
    });

    this.canvas = dialog.querySelector('canvas');
    this.status = dialog.querySelector('.frame-fit__status');
    this.file = dialog.querySelector('input');
    this.file.addEventListener('change', () => this.file.files[0] && this.usePhoto(this.file.files[0]));
    dialog.addEventListener('click', (event) => {
      const action = event.target.closest('[data-do]')?.dataset.do;
      if (action === 'camera') this.useCamera();
      if (action === 'photo') this.file.click();
      if (action === 'sample') this.usePhoto(this.dataset.sample);
      if (action === 'save') this.save();
      if (action === 'close') dialog.close();
    });
    dialog.addEventListener('close', () => this.reset());
    this.dialog = dialog;
    this.append(dialog);
  }

  open(index = this.chosen) {
    this.choose(index);
    this.dialog.showModal();
  }

  say(key) {
    this.status.textContent = key ? this.text[key] : '';
    this.status.dataset.state = key ?? '';
  }

  async choose(index) {
    this.chosen = index;
    this.dialog.querySelectorAll('.frame-fit__frame').forEach((pick, i) => pick.setAttribute('aria-pressed', String(i === index)));
    const frame = this.frames[index];
    try {
      frame.picture ??= await loadImage(frame.image);
      frame.ratio = frame.picture.naturalHeight / frame.picture.naturalWidth;
    } catch {
      return this.say('failed');
    }
    if (this.still) this.draw(this.still.picture, this.still.face);
  }

  async usePhoto(source) {
    this.stopCamera();
    this.say('loading');
    try {
      const landmarker = await loadFinder();
      const blob = typeof source === 'string' ? await (await fetch(source)).blob() : source;
      const whole = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      await landmarker.setOptions({ runningMode: 'IMAGE' });
      const first = landmarker.detect(whole).faceLandmarks[0];
      if (!first) return this.say('noFace');

      // Cut the photo down to the face and look again: a bigger face gives a better fit.
      const part = cropToFace(first, whole.width, whole.height);
      const picture = document.createElement('canvas');
      picture.width = 800;
      picture.height = 1000;
      picture.getContext('2d').drawImage(whole, part.x, part.y, part.w, part.h, 0, 0, picture.width, picture.height);
      const points = landmarker.detect(picture).faceLandmarks[0];
      if (!points) return this.say('noFace');
      this.still = { picture, face: measure(points, picture.width, picture.height) };
      this.draw(picture, this.still.face);
    } catch {
      this.say('failed');
    } finally {
      this.file.value = '';
    }
  }

  async useCamera() {
    this.stopCamera();
    this.say('loading');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
      });
    } catch {
      return this.say('noCamera');
    }
    if (!this.dialog.open) return stream.getTracks().forEach((track) => track.stop());
    this.still = undefined;
    const video = document.createElement('video');
    Object.assign(video, { srcObject: stream, muted: true, playsInline: true });
    this.video = video;
    try {
      const landmarker = await loadFinder();
      await landmarker.setOptions({ runningMode: 'VIDEO' });
      await video.play();
      const picture = document.createElement('canvas');
      const next = (step) => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(step) : requestAnimationFrame(step));
      const step = () => {
        if (this.video !== video) return; // closed, or switched to a photo
        const w = Math.min(video.videoWidth, video.videoHeight * 0.8);
        const h = w / 0.8;
        picture.width = Math.round(w);
        picture.height = Math.round(h);
        const pen = picture.getContext('2d', { willReadFrequently: true });
        pen.translate(picture.width, 0);
        pen.scale(-1, 1); // like a mirror
        pen.drawImage(video, (video.videoWidth - w) / 2, (video.videoHeight - h) / 2, w, h, 0, 0, picture.width, picture.height);
        const points = landmarker.detectForVideo(picture, performance.now()).faceLandmarks[0];
        this.draw(picture, points && measure(points, picture.width, picture.height), true);
        next(step);
      };
      next(step);
    } catch {
      this.stopCamera();
      this.say('failed');
    }
  }

  draw(picture, face, live = false) {
    const { canvas, frames, chosen } = this;
    const frame = frames[chosen];
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.hidden = false;
    this.dialog.querySelector('.frame-fit__intro').hidden = true;
    const pen = canvas.getContext('2d');
    pen.drawImage(picture, 0, 0);
    this.dialog.querySelector('[data-do="save"]').hidden = !face;
    if (!face) {
      this.last = undefined;
      return this.say('noFace');
    }
    if (Math.abs(face.turn) > MAX_TURN) return this.say('straight');
    if (!frame.ratio) return;

    if (live) {
      // How far apart the eyes are does not change, so the middle of many readings is steadier than any one of them.
      this.seen = [...this.seen, face.pupils].slice(-45);
      face.pxPerMm *= face.pupils / median(this.seen);
      face.pupils = median(this.seen);
    }
    const spot = place(face, frame);
    this.last = live ? ease(this.last, spot) : spot;
    const { x, y, angle, width, height, eyeLine } = this.last;
    pen.save();
    pen.translate(x, y);
    pen.rotate(angle);
    pen.shadowColor = 'rgba(0, 0, 0, .35)';
    pen.shadowBlur = width * 0.03;
    pen.shadowOffsetY = width * 0.02;
    pen.drawImage(frame.picture, -width / 2, -height * eyeLine, width, height);
    pen.restore();
    this.say(frame.size ? judge(face.pupils, frame.size) : undefined);
    this.dispatchEvent(new CustomEvent('frame-fit:drawn', { bubbles: true, detail: { face, spot: this.last, frame: frame.name } }));
  }

  save() {
    this.canvas.toBlob(async (blob) => {
      const file = new File([blob], 'glasses.jpg', { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/jpeg', 0.92);
  }

  stopCamera() {
    this.video?.srcObject?.getTracks().forEach((track) => track.stop());
    this.video = undefined;
    this.last = undefined;
    this.seen = [];
  }

  reset() {
    this.stopCamera();
    this.still = undefined;
    this.canvas.hidden = true;
    this.canvas.width = this.canvas.width; // empties it
    this.dialog.querySelector('.frame-fit__intro').hidden = false;
    this.dialog.querySelector('[data-do="save"]').hidden = true;
    this.say();
  }
}

if (globalThis.customElements && !customElements.get('frame-fit')) customElements.define('frame-fit', FrameFit);
