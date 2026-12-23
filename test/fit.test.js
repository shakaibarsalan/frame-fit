import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cropToFace, IRIS_MM, judge, measure, median, place, readSize } from '../theme/assets/frame-fit.js';

/**
 * Builds the few face points the sums use. The face looks at the camera, 4 pixels per millimetre,
 * eyes 62 mm apart, 140 mm between the temples, in a picture of 1000 x 1000.
 */
function face({ pxPerMm = 4, pupils = 62, turn = 0, roll = 0, mirrored = false } = {}) {
  const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const put = (n, x, y = 0) => {
    const px = (mirrored ? -x : x) * pxPerMm;
    points[n] = {
      x: (500 + px * Math.cos(roll) - y * pxPerMm * Math.sin(roll)) / 1000,
      y: (400 + px * Math.sin(roll) + y * pxPerMm * Math.cos(roll)) / 1000,
    };
  };
  const eye = (pupils / 2) * Math.cos(turn);
  const temple = 70 * Math.cos(turn);
  const nose = 70 * Math.sin(turn); // the bridge stands half a face width in front of the temples
  put(468, -eye); put(469, -eye - IRIS_MM / 2); put(471, -eye + IRIS_MM / 2);
  put(473, eye); put(474, eye - IRIS_MM / 2); put(476, eye + IRIS_MM / 2);
  put(127, -temple); put(356, temple); put(168, nose, -3);
  return measure(points, 1000, 1000);
}
const near = (actual, expected, by, what) => assert.ok(Math.abs(actual - expected) <= by, `${what}: ${actual}, expected ${expected}`);

test('reads the numbers printed inside a frame', () => {
  assert.deepEqual(readSize('52-18-140'), { lens: 52, bridge: 18, centres: 70, width: 132 });
  assert.equal(readSize('52□18 140').centres, 70);
  assert.equal(readSize('49/21').width, 129);
  for (const wrong of ['', null, undefined, 'medium', '140', '18-52-140']) assert.equal(readSize(wrong), null, String(wrong));
});

test('finds the scale and the distance between the eyes', () => {
  const found = face();
  near(found.pxPerMm, 4, 0.001, 'pixels per mm');
  near(found.pupils, 62, 0.01, 'eyes');
  near(found.turn, 0, 0.001, 'turn');
  near(found.centre.x, 500, 0.01, 'middle');
});

test('a frame is drawn in its real width, whatever the size of the face in the picture', () => {
  for (const pxPerMm of [1.5, 3, 4]) {
    const spot = place(face({ pxPerMm }), { width: 140, ratio: 0.4, eyeLine: 0.42 });
    near(spot.width / pxPerMm, 140, 0.01, `at ${pxPerMm} pixels per mm`);
    near(spot.height, spot.width * 0.4, 0.01, 'height');
  }
});

test('follows a tilted head', () => {
  for (const roll of [-0.3, 0.2]) near(face({ roll }).roll, roll, 0.001, 'tilt');
});

test('a turned head makes the frame narrower and moves it with the nose, and the eyes stay as far apart', () => {
  for (const turn of [-0.35, 0.25]) {
    const found = face({ turn });
    near(found.turn, turn, 0.001, 'turn');
    near(found.pupils, 62, 0.01, 'eyes');
    assert.equal(Math.sign(found.centre.x - 500), Math.sign(turn));
    near(place(found, { width: 140, ratio: 0.4, eyeLine: 0.4 }).width, 560 * Math.cos(turn), 0.1, 'width');
  }
});

test('a mirrored selfie gives the same size and an upright frame', () => {
  const found = face({ mirrored: true });
  near(found.pupils, 62, 0.01, 'eyes');
  near(found.roll, 0, 0.001, 'tilt');
});

test('tells when a frame is too wide or too narrow', () => {
  assert.equal(judge(63, readSize('52-18')), 'good');
  assert.equal(judge(56, readSize('58-14')), 'wide');
  assert.equal(judge(68, readSize('46-17')), 'narrow');
});

test('cuts a big photo down to the face and never leaves the picture', () => {
  const small = [{ x: 0.45, y: 0.1 }, { x: 0.55, y: 0.2 }];
  const part = cropToFace(small, 3000, 4000);
  near(part.w / part.h, 0.8, 0.001, 'shape');
  assert.ok(part.w < 1200, `keeps ${part.w} of 3000`);
  for (const [x, y] of [[0, 0], [0.9, 0.9], [0.5, 0.95]]) {
    const cut = cropToFace([{ x, y }, { x: x + 0.1, y: y + 0.1 }], 800, 600);
    assert.ok(cut.x >= 0 && cut.y >= 0 && cut.x + cut.w <= 800.001 && cut.y + cut.h <= 600.001, JSON.stringify(cut));
  }
});

test('takes the middle of many readings', () => assert.equal(median([70, 62, 61, 63, 20]), 62));
