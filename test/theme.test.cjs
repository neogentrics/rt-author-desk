'use strict';
// The shared themes (recon-theme): the copies under src/renderer/shared are exactly what theme.lock says, and they are what the app
// really loads. Nothing here reaches for the other repository: it's private, and CI has no access. The drift test is the suite's.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const lock = JSON.parse(read('theme.lock'));
const script = () => import('../scripts/theme-sync.mjs');
const FILES = ['backdrop.css', 'brand.js', 'buttons.css', 'carbon.css', 'crystal-colors.json', 'crystal.css', 'crystal.json', 'foil.svg', 'fonts-folder.mjs', 'fonts-native/atkinson-hyperlegible-next/AtkinsonHyperlegibleNext-Bold.ttf', 'fonts-native/atkinson-hyperlegible-next/AtkinsonHyperlegibleNext-Regular.ttf', 'fonts-native/atkinson-hyperlegible-next/LICENSE.txt', 'fonts-native/inter/Inter-Bold.ttf', 'fonts-native/inter/Inter-Regular.ttf', 'fonts-native/inter/LICENSE.txt', 'fonts-native/jetbrains-mono/JetBrainsMono-Bold.ttf', 'fonts-native/jetbrains-mono/JetBrainsMono-Regular.ttf', 'fonts-native/jetbrains-mono/LICENSE.txt', 'fonts-native/lexend/LICENSE.txt', 'fonts-native/lexend/Lexend-Bold.ttf', 'fonts-native/lexend/Lexend-Regular.ttf', 'fonts-native/literata/LICENSE.txt', 'fonts-native/literata/Literata-Bold.ttf', 'fonts-native/literata/Literata-Regular.ttf', 'fonts-native/opendyslexic/LICENSE.txt', 'fonts-native/opendyslexic/OpenDyslexic-Bold.otf', 'fonts-native/opendyslexic/OpenDyslexic-Regular.otf', 'fonts-user.js', 'fonts.css', 'fonts.json', 'fonts/atkinson-hyperlegible-next/LICENSE.txt', 'fonts/atkinson-hyperlegible-next/atkinson-hyperlegible-next-latin-ext-wght-normal.woff2', 'fonts/atkinson-hyperlegible-next/atkinson-hyperlegible-next-latin-wght-normal.woff2', 'fonts/atkinson-hyperlegible-next/font.css', 'fonts/inter/LICENSE.txt', 'fonts/inter/font.css', 'fonts/inter/inter-latin-ext-wght-normal.woff2', 'fonts/inter/inter-latin-wght-normal.woff2', 'fonts/jetbrains-mono/LICENSE.txt', 'fonts/jetbrains-mono/font.css', 'fonts/jetbrains-mono/jetbrains-mono-latin-ext-wght-normal.woff2', 'fonts/jetbrains-mono/jetbrains-mono-latin-wght-normal.woff2', 'fonts/lexend/LICENSE.txt', 'fonts/lexend/font.css', 'fonts/lexend/lexend-latin-ext-wght-normal.woff2', 'fonts/lexend/lexend-latin-wght-normal.woff2', 'fonts/literata/LICENSE.txt', 'fonts/literata/font.css', 'fonts/literata/literata-latin-ext-wght-normal.woff2', 'fonts/literata/literata-latin-wght-normal.woff2', 'fonts/opendyslexic/LICENSE.txt', 'fonts/opendyslexic/font.css', 'fonts/opendyslexic/opendyslexic-latin-400-normal.woff2', 'fonts/opendyslexic/opendyslexic-latin-700-normal.woff2', 'glass.css', 'holographic.css', 'look-check.js', 'looks.css', 'looks.json', 'matte.css', 'metallic.css', 'neon.css', 'picker.css', 'picker.js', 'preferences.js', 'retro.css', 'ribbon.js', 'settings.css', 'shape.css', 'shell-check.js', 'shell-colors.json', 'shell.css', 'shell.js', 'theme-button.js', 'theme.css', 'themes.json', 'tips.js'];

test('the shared files here are exactly what theme.lock says, taken in at a tag', async () => {
  const { verify } = await script();
  assert.deepEqual(verify(root), []);
  assert.equal(lock.source, 'neogentrics/recon-theme');
  assert.equal(lock.tag, 'v0.14.0');
  assert.equal(lock.commit, 'ddbd063ad4ddd6c136147fd99a6859941ac4feb3');
  assert.deepEqual(Object.keys(lock.pieces.theme.files), FILES);
  assert.match(read('.gitattributes'), /^\* text=auto eol=lf$/m, 'a checkout on Windows must not change a line ending, or the hashes would differ');
});

test('an edited, missing or added file is caught', async () => {
  const { THEME, verify } = await script();
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-drift-'));
  fs.cpSync(path.join(root, THEME.into), path.join(copy, THEME.into), { recursive: true });
  for (const f of [THEME.lock, 'package.json']) fs.cpSync(path.join(root, f), path.join(copy, f));
  assert.deepEqual(verify(copy), [], 'the copy starts clean');
  const file = path.join(copy, THEME.into, 'theme', 'metallic.css');
  const original = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, original.replace('.14', '.15')); // one shade a little stronger
  assert.ok(verify(copy).some((p) => /metallic\.css was changed here: change it in neogentrics\/recon-theme/.test(p)));
  fs.rmSync(file);
  assert.ok(verify(copy).some((p) => /metallic\.css is missing/.test(p)));
  fs.writeFileSync(file, original);
  fs.writeFileSync(path.join(copy, THEME.into, 'theme', 'mine.css'), '.toolbar {}');
  assert.ok(verify(copy).some((p) => p.includes('theme/mine.css isn’t in theme.lock')));
});

test('the app loads the suite\'s themes first, then its own styles, then every look and the buttons from looks.css last, and has no other copy of a theme', () => {
  const sheets = [...read('src/renderer/index.html').matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(sheets, ['fonts.css', 'shared/theme/theme.css', 'shared/theme/fonts.css', 'core/update-notice/update-notice.css', 'core/whats-new/whats-new.css', 'style.css', 'shared/theme/looks.css'], 'looks.css is linked after the app\'s own styles, or the looks and buttons do nothing');
  assert.match(read('src/renderer/look.js'), /import\('\.\/shared\/theme\/brand\.js'\)/, 'Customize Theme uses the suite\'s colour code');
  const sources = fs.readdirSync(path.join(root, 'src'), { recursive: true }).map((f) => `src/${String(f).split(path.sep).join('/')}`)
    .filter((f) => !f.startsWith('src/renderer/shared/'));
  assert.deepEqual(sources.filter((f) => /(theme|glass|metallic|crystal|neon|matte|retro|holographic|carbon|buttons)\.css$|\/(themes|crystal|crystal-colors)\.json$/.test(f)), [], 'nothing else goes by a shared file\'s name');
  // A theme's colours live in the shared stylesheet only: the app's own never picks a theme out by name.
  assert.doesNotMatch(read('src/renderer/style.css'), /data-theme=/);
});

test('no theme is named in the app\'s code, apart from the usual one and the old names that are moved once', () => {
  const list = JSON.parse(read('src/renderer/shared/theme/themes.json'));
  const ids = list.themes.map((t) => t.id);
  const files = ['src/main', 'src/shared', 'src/renderer'].flatMap((dir) => fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.js')).map((f) => `${dir}/${f}`));
  const found = [];
  for (const file of files) {
    // In shared/themes.js the lines for the usual theme and for the old names are the places a name has to be written.
    const text = read(file).split('\n').filter((line) => !/themeMode|MODE_LABELS|const MODES/.test(line) && !(file === 'src/shared/themes.js' && /^const (DEFAULT_THEME|RENAMED|WAS_GLASS_BY_ITSELF) =/.test(line))).join('\n');
    // A theme's name as a value. "colour" and the like are not ids, and sample data and Help's words are not choices in code.
    if (file === 'src/shared/help.js' || file === 'src/main/sample.js') continue;
    for (const id of ids) if (new RegExp(`(theme[^\\n]{0,40})['"\`]${id}['"\`]`, 'i').test(text)) found.push(`${file}: ${id}`);
  }
  assert.deepEqual(found, []);
});

test('theme-sync copies a tag into its own folder and writes theme.lock, and refuses a tag that has moved', async () => {
  const { sync } = await script();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-script-'));
  const repo = path.join(dir, 'recon-theme');
  const app = path.join(dir, 'app');
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { stdio: 'pipe' });
  fs.mkdirSync(path.join(repo, 'theme'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'modules.json'), JSON.stringify({ theme: { files: ['theme.css'] } }));
  fs.writeFileSync(path.join(repo, 'theme', 'theme.css'), ':root {}\n');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'first');
  git('tag', 'v1.0.0');
  fs.mkdirSync(path.join(app, 'src/renderer'), { recursive: true });
  fs.writeFileSync(path.join(app, 'src/renderer', 'keep.js'), 'x');
  fs.writeFileSync(path.join(app, 'package.json'), '{}');

  assert.deepEqual(sync({ root: app, tag: 'v1.0.0', source: repo }).problems, []);
  assert.equal(fs.readFileSync(path.join(app, 'src/renderer/shared/theme/theme.css'), 'utf8'), ':root {}\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(app, 'theme.lock'), 'utf8')).source, 'neogentrics/recon-theme');
  assert.equal(fs.readFileSync(path.join(app, 'src/renderer', 'keep.js'), 'utf8'), 'x', 'nothing outside its own folder is touched');

  assert.throws(() => sync({ root: app, tag: 'main', source: repo }), /isn’t a tag like/);
  fs.writeFileSync(path.join(repo, 'theme', 'theme.css'), ':root { color: red }\n');
  git('commit', '-q', '-am', 'second');
  git('tag', '-f', 'v1.0.0');
  assert.throws(() => sync({ root: app, tag: 'v1.0.0', source: repo }), /has moved/);
});

// buttons.css (recon-theme 0.5.0) only knows some names, and a button with another name gets no colour from it and nothing warns you. So every class this
// app puts on a button is listed here with what the suite does for it, and a new one fails this test until someone decides.
test('every class this app gives a button is either one the suite\'s buttons style, or one the app keeps plain on purpose', () => {
  const STYLED = ['tb-btn', 'tb-primary', 'big-btn', 'seg-btn', 'active']; // .tb-btn (toolbar), .tb-primary and .big-btn (the main one), .seg button.active (the Look switch)
  const PLAIN = ['primary', 'danger', 'small', 'link', 'cellbtn', 'sort']; // plain on purpose: row actions, links, the grid's squares, column headings. 'primary' becomes big-btn
  const dir = path.join(root, 'src', 'renderer');
  const used = new Set();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const m of text.matchAll(/h\('button',\s*\{([^}]*)\}/g)) {
      for (const c of m[1].matchAll(/class:\s*(?:'([^']*)'|`([^`]*)`)/g)) for (const name of (c[1] ?? c[2]).replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean)) used.add(name);
    }
  }
  const unknown = [...used].filter((name) => ![...STYLED, ...PLAIN].includes(name));
  assert.deepEqual(unknown, [], `a button class the suite's buttons.css may not know: ${unknown.join(', ')}`);
  // The two the suite does style are really drawn that way: the toolbar's buttons, and every main button of a dialog (dom.js adds big-btn to class "primary").
  assert.match(read('src/renderer/toolbar.js'), /class: `tb-btn\$\{primary \? ' primary tb-primary' : ''\}`/);
  assert.match(read('src/renderer/dom.js'), /classList\.contains\('primary'\)\) el\.classList\.add\('big-btn'\)/);
});
