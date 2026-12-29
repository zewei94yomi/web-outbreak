'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Game = require('../public/game.js');

const ids = ['assault', 'guard', 'medic', 'engineer', 'walker', 'carrier', 'fiend', 'clerk'];
const DOCK_MODELS = Object.fromEntries(ids.map(id =>
  [id, fs.readFileSync(require.resolve('../public/models/' + id + '.glb'), 'base64')]));
// Use the same local loader as the standalone build. Only JPEG decoding needs
// a browser. A model missing from this bundle cannot silently fall back to fetch.
const browser = vm.createContext({
  Game, DOCK_MODELS, Blob, URL, TextDecoder, atob, document: {},
  Image: class { async decode() { assert.ok(this.src.startsWith('blob:')); } }
});
for (const file of ['three.min', 'motion-capture', 'skinned', 'actors']) {
  vm.runInContext(fs.readFileSync(require.resolve('../public/' + file + '.js'), 'utf8'), browser);
}
const T = browser.THREE;
const loaded = new Promise(resolve => setImmediate(resolve));
const walker = (id, x = 30) => ({ id, x, y: 75, ground: 12, a: Math.PI/2, hp: 5, type: 'normal' });

async function stage(t) {
  await loaded;
  const scene = new T.Scene(), actors = browser.createActors(T, scene);
  let clock = 1000;
  t.after(() => {
    const resources = new Set();
    for (const mesh of scene.children) {
      if (!mesh.geometry.attributes.dockJoints) continue;
      for (const resource of [mesh.geometry, mesh.material, mesh.customDepthMaterial, palette(mesh)]) {
        resources.add(resource);
        resource.addEventListener('dispose', () => resources.delete(resource));
      }
    }
    actors.dispose();
    assert.equal(scene.children.length, 0);
    assert.equal(resources.size, 0, 'undisposed skin batch resources');
  });
  return {
    actors,
    frame(state, ms = 30) {
      actors.update(state, null, clock += ms, ms / 1000);
      return scene.children.filter(m => m.visible && m.geometry.attributes.dockJoints);
    }
  };
}

function palette(mesh) {
  function texture(material, source) {
    const shader = { ...source, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /transformed\s*=.*vec4\(position/);
    return shader.uniforms.dockPose.value;
  }
  const tex = texture(mesh.material, T.ShaderLib.standard);
  assert.equal(texture(mesh.customDepthMaterial, T.ShaderLib.depth), tex, 'shadow pose differs');
  assert.equal(tex.image.width, 17 * 4);
  return tex;
}

function matrices(mesh, row = 0) {
  const { data, height, width } = palette(mesh).image;
  const slot = Math.floor(mesh.geometry.attributes.dockRow.getX(row) * height);
  assert.equal(slot, row);
  return Array.from({ length: 17 }, (_, i) => {
    const m = new T.Matrix4().fromArray(data, slot * width * 4 + i * 16);
    assert.ok(m.elements.every(Number.isFinite) && Math.abs(m.determinant()) > 1e-6, mesh.name + ' joint ' + i);
    return m;
  });
}

// Evaluate the vertex shader's four-way skinning on the CPU. This detects
// mismatches between aim anchors and actual animated geometry without WebGL.
function bounds(mesh, row = 0) {
  const { position, dockJoints, dockWeights } = mesh.geometry.attributes;
  const pose = matrices(mesh, row), box = new T.Box3(), v = new T.Vector3(), out = new T.Vector3();
  for (const i of new Set(mesh.geometry.index.array)) {
    out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const weight = dockWeights.getComponent(i, k);
      if (!weight) continue;
      const joint = dockJoints.getComponent(i, k);
      out.addScaledVector(v.fromBufferAttribute(position, i).applyMatrix4(pose[joint]), weight);
    }
    box.expandByPoint(out);
  }
  return box;
}

test('all eight GLBs animate on the real actor path, with separate poses after a crowd batch grows', async t => {
  const { actors, frame } = await stage(t);
  const players = Object.keys(Game.ROLES).map((role, slot) =>
    ({ id: role, role, slot, weapon: role, hp: 100, x: slot * 80, y: 0, a: Math.PI/2 }));
  const zombies = Array.from({ length: 17 }, (_, i) => walker(3 * (i+1), 110*i));
  zombies.push(walker(1), walker(2), { ...walker(4), type: 'boss', lord: 2 });
  const state = { players, zombies };
  const meshes = frame(state);
  assert.deepEqual(Array.from(meshes, m => m.name).sort(), ids.map(id => 'Dock · ' + id).sort());
  for (const m of meshes) {
    assert.ok(m.geometry.isInstancedBufferGeometry && m.geometry.attributes.position.count > 10000);
    assert.ok(m.material.map && m.material.normalMap && m.material.roughnessMap);
    for (let row = 0; row < m.geometry.instanceCount; row++) matrices(m, row);
  }
  const crowd = meshes.find(m => m.name === 'Dock · walker');
  assert.equal(crowd.geometry.instanceCount, 17);
  assert.ok(bounds(crowd, 16).min.x > bounds(crowd, 0).max.x + 1600);
  const before = meshes.map(m => matrices(m));
  for (const p of [...players, ...zombies]) p.moving = true;
  for (let i = 0; i < 7; i++) frame(state);
  meshes.forEach((m, index) => matrices(m).forEach((joint, i) => {
    // Translation alone would pass even for a frozen model sliding across the floor.
    const prior = before[index][i].elements;
    assert.ok(joint.elements.slice(0, 12).some((v, j) => Math.abs(v - prior[j]) > 1e-4), m.name + ' joint ' + i);
  }));
  actors.reset();
  assert.ok(meshes.every(m => !m.visible && !m.geometry.instanceCount));
  assert.equal(actors.anchors(zombies[0].id), undefined);
});

test('hit anchors follow the skinned body through kneeling, crawling and shotgun flight, then expire', async t => {
  const { actors, frame } = await stage(t);
  const z = walker(3), live = { players: [], zombies: [z] }, empty = { players: [] };
  function sample(changes) {
    Object.assign(z, changes);
    const [mesh] = frame(live, 80);
    const box = bounds(mesh);
    const { head, body, legs } = actors.anchors(z.id);
    for (const point of [head, body, legs]) assert.ok(box.containsPoint(point));
    return { top: box.max.y, bottom: box.min.y, head: head.clone(), body: body.clone(), legs: legs.clone() };
  }
  const standing = sample({});
  assert.ok(standing.head.y > standing.body.y && standing.body.y > standing.legs.y);
  assert.ok(standing.top > z.ground + 40);
  const kneeling = sample({ kneel: .4 });
  assert.ok(kneeling.head.y < standing.head.y - 7 && kneeling.top < standing.top - 7);
  const crawling = sample({ kneel: 0, crawl: true, moving: true });
  assert.ok(crawling.head.y < kneeling.head.y - 10 && crawling.top < kneeling.top - 10);
  assert.ok(crawling.head.z > crawling.legs.z + 16);
  const air = sample({ crawl: false, moving: false, air: .2, airMax: .4, pushDir: 0, lift: 31 });
  assert.ok(air.bottom > z.ground + 12 && air.top > standing.top + 10);
  assert.ok(air.head.x > z.x + 10 && air.legs.y > standing.legs.y + 12);
  actors.event({ type: 'kill', target: z.id, dir: 0, force: 1.68, blast: 89, lift: z.lift });
  const [corpse] = frame(empty, 24);
  assert.equal(actors.anchors(z.id), undefined);
  frame(empty, 550);
  assert.ok(bounds(corpse).min.x > z.x + 55);
  assert.equal(frame(empty, 650).length, 0);
  assert.equal(corpse.geometry.instanceCount, 0);
});
