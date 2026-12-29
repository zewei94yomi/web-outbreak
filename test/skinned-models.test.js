'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { host } = require('../server.js');

const ids = ['assault', 'guard', 'medic', 'engineer', 'walker', 'carrier', 'fiend', 'clerk'];
const read = id => fs.readFileSync(path.join(__dirname, '../public/models', id + '.glb'));
const bones = ['hips', 'spine', 'chest', 'neck', 'head',
  'leftArm', 'leftForearm', 'leftHand', 'leftThigh', 'leftShin', 'leftFoot',
  'rightArm', 'rightForearm', 'rightHand', 'rightThigh', 'rightShin', 'rightFoot'];

// The renderer expects a self-contained GLB with tightly packed attributes.
function unpack(data) {
  assert.equal(data.toString('ascii', 0, 4), 'glTF');
  assert.equal(data.readUInt32LE(4), 2);
  assert.equal(data.readUInt32LE(8), data.length);
  assert.equal(data.toString('ascii', 16, 20), 'JSON');
  const end = 20 + data.readUInt32LE(12);
  const gltf = JSON.parse(data.toString('utf8', 20, end));
  assert.equal(data.readUInt32LE(end + 4), 0x004e4942);
  const bin = data.subarray(end + 8);
  assert.equal(data.readUInt32LE(end), bin.length);
  assert.deepEqual(gltf.buffers, [{ byteLength: bin.length }]);
  function view(i) {
    const { buffer, byteOffset, byteLength, byteStride } = gltf.bufferViews[i];
    assert.equal(buffer, 0);
    assert.equal(byteStride, undefined);
    assert.ok(byteOffset >= 0 && byteLength > 0 && byteOffset + byteLength <= bin.length);
    return bin.subarray(byteOffset, byteOffset + byteLength);
  }
  function attr(i, type, componentType, count) {
    const a = gltf.accessors[i], data = view(a.bufferView);
    assert.equal(a.byteOffset ?? 0, 0);
    assert.equal(a.componentType, componentType);
    assert.equal(a.type, type);
    if (count !== undefined) assert.equal(a.count, count);
    const C = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[componentType];
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    assert.equal(data.byteLength, a.count * width * C.BYTES_PER_ELEMENT);
    return new C(data.buffer, data.byteOffset, a.count * width);
  }
  return { gltf, view, attr };
}

for (const id of ids) test(id + ' carries PBR textures, a bound skeleton and two valid mesh resolutions', () => {
  const { gltf, view, attr } = unpack(read(id));
  const root = gltf.scenes[gltf.scene].nodes.map(i => gltf.nodes[i]).find(n => n.skin !== undefined);
  const mesh = gltf.meshes[root.mesh], skin = gltf.skins[root.skin], p = mesh.primitives[0];
  const mat = gltf.materials[p.material], pbr = mat.pbrMetallicRoughness;
  const maps = [pbr.baseColorTexture, pbr.metallicRoughnessTexture, mat.normalTexture];
  const images = maps.map(m => gltf.images[gltf.textures[m.index].source]);
  assert.deepEqual(images, gltf.images, 'images must follow the renderer texture order');
  assert.equal(new Set(images.map(m => m.bufferView)).size, 3);
  for (const image of images) {
    assert.equal(image.mimeType, 'image/jpeg');
    const bytes = view(image.bufferView);
    assert.equal(bytes.readUInt16BE(0), 0xffd8);
    assert.equal(bytes.readUInt16BE(bytes.length - 2), 0xffd9);
  }

  assert.deepEqual(skin.joints.map(i => gltf.nodes[i].name), bones);
  const bind = attr(skin.inverseBindMatrices, 'MAT4', 5126, bones.length);
  const visited = new Set();
  function checkJoint(index, parent) {
    assert.ok(!visited.has(index) && skin.joints.includes(index));
    visited.add(index);
    const node = gltf.nodes[index], offset = skin.joints.indexOf(index) * 16;
    const position = node.translation.map((v, i) => v + parent[i]);
    // At rest every joint world transform must cancel its inverse bind matrix.
    const [x,y,z] = position;
    const expected = [1,0,0,0, 0,1,0,0, 0,0,1,0, -x,-y,-z,1];
    assert.ok(expected.every((v, i) => Math.abs(v - bind[offset + i]) < 1e-6), node.name);
    for (const child of node.children || []) checkJoint(child, position);
  }
  checkJoint(skin.skeleton, [0,0,0]);
  assert.equal(visited.size, bones.length);

  const a = p.attributes, pos = attr(a.POSITION, 'VEC3', 5126), count = pos.length / 3;
  assert.ok(pos.every(Number.isFinite));
  assert.ok(attr(a.NORMAL, 'VEC3', 5126, count).every(Number.isFinite));
  assert.ok(attr(a.TEXCOORD_0, 'VEC2', 5126, count).every(Number.isFinite));
  const weights = attr(a.WEIGHTS_0, 'VEC4', 5121, count);
  const joints = attr(a.JOINTS_0, 'VEC4', 5121, count);
  assert.equal(gltf.accessors[a.WEIGHTS_0].normalized, true);
  assert.ok(joints.every(j => j < bones.length));
  assert.ok(weights.some((w,i) => i % 4 === 1 && w > 0), 'no blended weights');
  for (let i = 0; i < weights.length; i += 4) {
    assert.equal(weights[i] + weights[i+1] + weights[i+2] + weights[i+3], 255);
  }
  const main = attr(p.indices, 'SCALAR', 5123), crowd = attr(mesh.extras.crowd, 'SCALAR', 5123);
  assert.ok(crowd.length > 0 && crowd.length < main.length / 2);
  for (const indices of [main, crowd]) {
    assert.equal(indices.length % 3, 0);
    assert.ok(indices.every(i => i < count));
    const active = new Set();
    for (const i of indices) {
      for (let j = i*4; j < i*4+4; j++) if (weights[j]) active.add(joints[j]);
    }
    assert.equal(active.size, bones.length, 'mesh leaves a joint unused');
  }
});

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-models-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('LAN server delivers every binary GLB intact with its model MIME type', async t => {
  const { local, server } = await host({ port: 0, archiveDir: tempDir(t) });
  t.after(() => { server.close(); server.closeAllConnections(); });
  for (const id of ids) {
    const response = await fetch(local + '/models/' + id + '.glb');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'model/gltf-binary');
    assert.ok(read(id).equals(Buffer.from(await response.arrayBuffer())), id);
  }
});

test('offline practice embeds the same raw base64 models before the skin loader executes', t => {
  const dir = tempDir(t), file = path.join(dir, 'solo.html');
  execFileSync(process.execPath, [require.resolve('../build-practice.js'), file], { cwd: dir });
  const html = fs.readFileSync(file, 'utf8'), prefix = '<script>window.DOCK_MODELS=';
  const start = html.indexOf(prefix), end = html.indexOf(';\n', start);
  assert.ok(start >= 0 && end > start);
  const models = JSON.parse(html.slice(start + prefix.length, end));
  const loader = fs.readFileSync(require.resolve('../public/skinned.js'), 'utf8');
  assert.ok(html.startsWith(loader.slice(0, 120), end + 2));
  assert.deepEqual(Object.keys(models).sort(), [...ids].sort());
  for (const id of ids) assert.ok(models[id] === read(id).toString('base64'), id);
});
