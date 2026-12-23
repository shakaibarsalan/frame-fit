// Runs Shopify's own Theme Check on the section and its assets.
import { fileURLToPath } from 'node:url';
import { check } from '@shopify/theme-check-node';

const offenses = await check(fileURLToPath(new URL('../theme', import.meta.url)));
for (const { check: rule, message, uri, start } of offenses) console.log(`${uri.split('/theme/')[1]}:${start.line + 1} ${rule}: ${message}`);
console.log(offenses.length ? `${offenses.length} problems` : 'Theme Check: no problems');
process.exit(offenses.length ? 1 : 0);
