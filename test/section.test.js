// Renders the section the way a shop does and reads the list of frames it hands to the page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Liquid } from 'liquidjs';
import { readSize } from '../theme/assets/frame-fit.js';

const theme = fileURLToPath(new URL('../theme', import.meta.url));
const liquid = new Liquid({ partials: `${theme}/snippets`, extname: '.liquid' });
liquid.registerFilter('image_url', (image) => image && `https://cdn.shopify.com/${image}?width=1200`);
liquid.registerFilter('asset_url', (name) => `/assets/${name}`);
liquid.registerFilter('stylesheet_tag', (url) => `<link rel="stylesheet" href="${url}">`);
const [section, schema] = readFileSync(`${theme}/sections/frame-fit.liquid`, 'utf8').split('{% schema %}');

const product = (id, title, { image, size, description = '' } = {}) => ({
  id,
  title,
  description,
  metafields: { custom: { tryon_image: { value: image }, frame_size: { value: size } } },
});
const render = (item, more = [], design = false) =>
  liquid.parseAndRender(section, {
    product: item,
    section: { settings: { button: 'See it on you', intro: 'Your picture stays here.', accent: '#17352f', more: { products: more } } },
    request: { design_mode: design },
  });
const frames = (html) => JSON.parse(html.match(/data-frames>([\s\S]*?)<\/script>/)[1]);

test('hands over the product, then the other frames that have a picture', async () => {
  const html = await render(product(1, 'Square "52"', { image: 'square.png', size: '52-18-145' }), [
    product(1, 'Square "52"', { image: 'square.png', size: '52-18-145' }),
    product(2, 'No picture yet'),
    product(3, 'Round', { image: 'round.png', size: '49-21-145' }),
  ]);
  assert.deepEqual(frames(html).map(({ name, size }) => [name, size]), [['Square "52"', '52-18-145'], ['Round', '49-21-145']]);
  assert.match(frames(html)[0].image, /square\.png\?width=1200$/);
  assert.equal(JSON.parse(html.match(/data-text>([\s\S]*?)<\/script>/)[1]).title, 'See it on you');
});

test('reads the size from the description when there is no metafield', async () => {
  const description = '<h3>Features &amp; Size:</h3><ul><li>Color: Black</li><li>Size: <b>56</b> □ 17</li><li>Length: 142</li></ul>';
  const [frame] = frames(await render(product(1, 'Classic', { image: 'classic.png', description })));
  assert.equal(readSize(frame.size)?.centres, 73);
});

test('a product without a picture shows nothing to shoppers and a hint in the theme editor', async () => {
  assert.equal((await render(product(1, 'New'))).trim(), '');
  assert.match(await render(product(1, 'New'), [], true), /custom\.tryon_image/);
});

test('the settings are valid JSON', () => {
  assert.equal(JSON.parse(schema.replace('{% endschema %}', '')).name, 'Glasses try-on');
});
