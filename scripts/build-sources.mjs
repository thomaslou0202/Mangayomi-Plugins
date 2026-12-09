import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const checking = process.argv.includes('--check');
try {
  const common = read('templates/native-novel-common.js');
  const dictionary = Object.create(null);
  for (const name of ['TSCharacters.txt', 'TSPhrases.txt']) {
    for (const line of read(`data/opencc/${name}`).split(/\r?\n/)) {
      if (!line || line.startsWith('#')) continue;
      const [key, values] = line.split('\t');
      if (!key || !values) throw new Error(`Malformed OpenCC dictionary: ${name}`);
      dictionary[key] = values.split(' ')[0];
    }
  }
  const maxLength = Math.max(...Object.keys(dictionary).map(key => Array.from(key).length));
  if (Object.keys(dictionary).length < 4000) throw new Error('Incomplete OpenCC data');
  // Every GBK double-byte position, for Wenku8's search form encoding.
  const gbkDecoder = new TextDecoder('gbk'), gbk = [];
  for (let lead = 0x81; lead <= 0xfe; lead++) for (let trail = 0x40; trail <= 0xfe; trail++) if (trail !== 0x7f) gbk.push(gbkDecoder.decode(new Uint8Array([lead, trail])));
  if (gbk.length !== 23940) throw new Error('Incomplete GBK table');
  const quote = value => JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  for (const name of ['sfacg', 'eightbook', 'twbook', 'qidian', 'linovelib', 'lightnovel', 'wenku8']) {
    let source = read(`templates/${name}.js`).replace('/*__COMMON__*/', () => common);
    if (name === 'wenku8') source = source.replace('/*__GBK__*/', () => quote(gbk.join('')));
    if (name === 'sfacg' || name === 'qidian' || name === 'wenku8') source = source.replace('/*__T2S_DICT__*/', () => quote(dictionary))
      .replace('/*__T2S_MAX__*/', String(maxLength)).replace('/*__OPENCC_NOTICE__*/', () => '/*\n' + read('OPENCC-LICENSE.txt').replace(/\*\//g, '* /') + '\n*/');
    if (name === 'twbook') source = source.replace('/*__FONT_MAP__*/', () => quote(JSON.parse(read('data/twbook-f24092-map.json'))));
    if (name === 'linovelib') source = source.replace('/*__LV_DESKTOP__*/', () => read('templates/linovelib-desktop.js'));
    if (name === 'linovelib' || name === 'lightnovel') source = source
      .replace('/*__LV_OPENCC__*/', () => read('node_modules/opencc-js/dist/umd/cn2t.js'))
      .replace('/*__LV_OPENCC_NOTICE__*/', () => '/*\nopencc-js 1.4.2 (MIT); bundled opencc-data (Apache-2.0).\n' +
        (read('node_modules/opencc-js/LICENSE') + '\n' + read('node_modules/opencc-js/THIRD_PARTY_LICENSES.md')).replace(/\*\//g, '* /') + '\n*/');
    if (/\/\*__[A-Z0-9_]+__\*\//.test(source)) throw new Error(`Unresolved template: ${name}`);
    const relative = `javascript/novel/src/zh/${name}.js`, file = path.join(root, relative);
    if (checking) {
      if (!fs.existsSync(file) || read(relative) !== source) throw new Error(`${relative} is stale; run npm run build`);
    } else fs.writeFileSync(file, source);
  }
  console.log(`${checking ? 'Verified' : 'Generated'} SFACG, 8book, TWBook, Qidian, Linovelib, LightNovel.fun and Wenku8 standalone sources.`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
