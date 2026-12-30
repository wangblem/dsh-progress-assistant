import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const manifest = JSON.parse(read('package.json'));
const patch = read('cordis.patch.yml');
const client = read('client.js');

assert.equal(manifest.name, 'dsh-progress-assistant');
assert.equal(manifest.license, 'MIT');
assert.equal(manifest.engines?.dsh, '>=0.3.0-rc.5 <0.5.0-0');
assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml');
assert.equal(manifest.dsh?.client?.platform, 'web');
assert.match(patch, new RegExp(`name: ${manifest.name}(?:\\s|$)`));
assert.ok(client.includes(`id: '${manifest.name}'`), 'client loader id must match package name');
assert.equal((await import(pathToFileURL(path.join(root, 'index.js')).href)).name, manifest.name);

const screenshotConfig = JSON.parse(read('screenshots.json'));
const images = Array.isArray(screenshotConfig) ? screenshotConfig : screenshotConfig.screenshots;
assert.ok(Array.isArray(images) && images.length >= 1 && images.length <= 8, 'expected 1-8 screenshots');
for (const file of manifest.files) {
  assert.ok(fs.existsSync(path.join(root, file)), `published file is missing: ${file}`);
}
for (const image of images) {
  assert.ok(!path.isAbsolute(image) && !image.split(/[\\/]/).includes('..'), `unsafe screenshot path: ${image}`);
  assert.ok(fs.existsSync(path.join(root, image)), `screenshot is missing: ${image}`);
}
for (const file of ['index.js', 'client.js', 'lib/engine.js', 'lib/participation.js', 'lib/store.js', 'lib/util.js', 'scripts/check.mjs', 'test/host.test.mjs']) {
  const checked = spawnSync(process.execPath, ['--check', path.join(root, file)], { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr || `syntax check failed: ${file}`);
}
for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'lib/engine.js', 'lib/participation.js', 'lib/store.js', 'lib/util.js']) {
  assert.doesNotMatch(read(file), /[A-Za-z]:[\\/](?:deepseek|Users)[\\/]|_work[\\/]|\.credentials\.yaml/i, `local path or private artifact reference in ${file}`);
}
assert.ok(!manifest.files.includes('_work'), '_work must never be published');
console.log(`dsh-progress-assistant ${manifest.version}: manifest, loader id, syntax, shipped files and screenshots OK`);
