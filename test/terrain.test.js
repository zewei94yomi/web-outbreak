'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Terrain = require('../public/terrain.js');

test('every warehouse has a level, reachable cache and an unobstructed entrance', () => {
  const warehouses = Terrain.buildings.filter(b => b.kind === 'warehouse');
  assert.ok(warehouses.length);
  assert.equal(Terrain.rooms.length, warehouses.length);
  assert.equal(new Set(Terrain.rooms.map(r => r.id)).size, warehouses.length);
  for (const { x, y } of warehouses) {
    const room = Terrain.roomAt(x, y);
    const { door, cache, floor } = room;
    const outside = { x: door.x, y: door.y + 48 };
    assert.equal(Terrain.roomAt(outside.x, outside.y), null);
    assert.equal(Terrain.roomAt(cache.x, cache.y), room);
    assert.equal(Terrain.height(cache.x, cache.y), floor);
    assert.equal(Terrain.height(door.x, door.y), floor);
    if(door.x===x)assert.ok(Terrain.clear(outside, cache, 18), room.name);
    else{
      assert.equal(Terrain.clear(outside, cache, 18),false,room.name);
      assert.ok(Terrain.clear(outside,{x:door.x,y},18));
      assert.ok(Terrain.clear({x:door.x,y},cache,18));
    }
    assert.ok(Terrain.walkable(door.x, door.y, 39), room.name);
  }
});

test('warehouse sides, rear wall, and joints stop bullets and movement', () => {
  for (const room of Terrain.rooms) {
    const { x, y, w, h, cache, side } = room;
    const back = { x, y: y - h / 2 - 60 };
    assert.equal(Terrain.clear(back, cache), false);
    assert.equal(Terrain.clear(back, cache, 18), false);
    for (const sign of [-1, 1]) {
      assert.equal(Terrain.clear(cache, { x: x + sign * w, y }), !!room.west&&sign<0);
      // A ray following the shelving must still hit the intersecting back wall.
      const seam = x + sign * (w / 2 - side);
      assert.equal(Terrain.clear({ x: seam, y: back.y }, { x: seam, y }), false);
      const fit = Terrain.fit({ x: seam, y: y - h / 2 + room.wall }, 18);
      assert.ok(Terrain.walkable(fit.x, fit.y));
      assert.equal(Terrain.roomAt(fit.x, fit.y), room);
    }
  }
});
test('the clinic has a walkable west entrance and a solid ward divider, and every exterior panel is usable',()=>{
  const ward=Terrain.rooms[2],left={x:ward.west.x-80,y:ward.y};
  assert(Terrain.clear(left,{x:ward.x-64,y:ward.y},39));
  assert(!Terrain.clear({x:ward.x-60,y:ward.y-45},{x:ward.x+60,y:ward.y-45}));
  for(const room of Terrain.rooms){
    for(const p of [room.panel,...Object.values(room.ladder||{})])assert(Terrain.walkable(p.x,p.y,18),room.name);
    for(let i=-room.w/2;i<=room.w/2;i+=10)for(let j=-room.h/2;j<=room.h/2;j+=10){
      for(const r of [18,39]){
        const p=Terrain.fit({x:room.x+i,y:room.y+j},r);
        assert(Terrain.walkable(p.x,p.y,r),room.name);
      }
    }
  }
});

test('all infected sizes can route around a warehouse, enter its door and return', () => {
  for (const room of Terrain.rooms) {
    const behind = { x: room.x, y: room.y - room.h / 2 - 60 };
    for (const r of [13, 16, 18, 24, 39]) {
      // The boss needs more clearance behind the cache than a survivor does.
      let at = behind;
      for (const goal of [room.cache, behind]) {
        const end = Terrain.fit({ ...goal }, r);
        for (let i = 0; i < 12 && (at.x !== end.x || at.y !== end.y); i++) {
          const next = Terrain.waypoint(at, goal, r);
          assert.ok(Terrain.walkable(next.x, next.y, r));
          assert.ok(Terrain.clear(at, next, r));
          at = next;
        }
        assert.deepEqual(at, end, room.name + ' radius ' + r);
      }
    }
  }
});

test('convoy lanes stay open and the three elevated firing positions overlook clear approaches', () => {
  for (const from of Terrain.zones) for (const to of Terrain.zones) {
    if (from.x === to.x || from.y === to.y) assert.ok(Terrain.clear(from,to,39));
  }
  assert.equal(Terrain.forts.length, 3);
  for (const fort of Terrain.forts) {
    assert.ok(Terrain.walkable(fort.x, fort.y, 96));
    assert.ok(Terrain.clear(fort, fort.front, 39));
    assert.equal(fort.spawns.length, 15);
    const middle = {x:(fort.x+fort.front.x)/2, y:(fort.y+fort.front.y)/2};
    assert.ok(Terrain.height(fort.x,fort.y) > Terrain.height(middle.x,middle.y) + 20);
    for (const p of fort.spawns) {
      assert.ok(Terrain.walkable(p.x,p.y,39));
      assert.ok(Terrain.clear(p,fort));
      const d = Math.hypot(fort.x-p.x,fort.y-p.y);
      assert.ok(d >= 490 && d <= 610);
    }
  }
});

test('the two banks on either side of each firing lane stop shots without isolating their flanks', () => {
  for (const fort of Terrain.forts) {
    const walls=Terrain.fortWalls.filter(w=>w.fort===fort.id);
    assert.equal(walls.length,2);
    for (const wall of walls) {
      const dx=fort.x===fort.front.x ? wall.w/2+42 : 0;
      const dy=dx ? 0 : wall.h/2+42;
      let at={x:wall.x-dx, y:wall.y-dy};
      const goal={x:wall.x+dx, y:wall.y+dy};
      assert.ok(!Terrain.walkable(wall.x,wall.y));
      assert.ok(!Terrain.clear(at,goal));
      for (let i=0;i<8 && (at.x!==goal.x||at.y!==goal.y);i++) {
        const next=Terrain.waypoint(at,goal,39);
        assert.ok(Terrain.clear(at,next,39));
        assert.ok(Terrain.walkable(next.x,next.y,39));
        at=next;
      }
      assert.deepEqual(at,goal);
    }
  }
});
