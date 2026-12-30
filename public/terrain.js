// Shared by the authoritative simulation, squad navigation, minimap and 3D scene.
(function (root, create) {
  if (typeof module === 'object' && module.exports) module.exports = create();
  else root.Terrain = create();
})(globalThis, function () {
  'use strict';
  const W = 4000, H = 2550;
  const zones = [
    { x: 2000, y: 1275, name: '中央停机坪' },
    { x: 760, y: 490, name: '信号高地' },
    { x: 2000, y: 490, name: '北部中继所' },
    { x: 3240, y: 490, name: '主电站' },
    { x: 760, y: 1275, name: '高架仓' },
    { x: 3240, y: 1275, name: '运货站' },
    { x: 760, y: 2060, name: '集装箱区' },
    { x: 2000, y: 2060, name: '干船坞' },
    { x: 3240, y: 2060, name: '油罐区' }
  ];
  const buildings = [
    // The central apron. Reserve broad through streets in both directions.
    [1630, 1030, 212, 140, 91, 'warehouse'],
    [2360, 1060, 168, 70, 51, 'container'],
    [2530, 838, 94, 94, 122, 'tower'],
    [1710, 1540, 86, 156, 56, 'container'],
    [1470, 1580, 112, 112, 83, 'tank'],
    [2410, 1520, 226, 132, 87, 'warehouse'],
    // The upland relay and western freight sheds.
    [372, 282, 260, 138, 95, 'warehouse'],
    [1120, 270, 106, 106, 116, 'tower'],
    [1670, 284, 232, 142, 104, 'warehouse'],
    [520, 696, 94, 94, 125, 'tower'],
    [398, 994, 238, 164, 92, 'warehouse'],
    [1030, 742, 260, 166, 84, 'warehouse'],
    [1050, 1040, 80, 152, 51, 'container'],
    [1430, 686, 92, 92, 125, 'tower'],
    // The eastern power station.
    [2230, 272, 88, 88, 123, 'tower'],
    [2810, 280, 160, 70, 47, 'container'],
    [3630, 276, 124, 124, 110, 'tank'],
    [2240, 685, 164, 74, 51, 'container'],
    [2900, 707, 246, 156, 93, 'warehouse'],
    [2950, 1035, 128, 128, 106, 'tank'],
    [3500, 702, 90, 90, 116, 'tower'],
    [3630, 1020, 256, 156, 92, 'warehouse'],
    // The container yard, dry dock and tank farm.
    [367, 1490, 168, 76, 51, 'container'],
    [504, 1770, 76, 168, 51, 'container'],
    [978, 1520, 80, 160, 54, 'container'],
    [1168, 1810, 168, 76, 51, 'container'],
    [1630, 1854, 222, 128, 82, 'warehouse'],
    [363, 2256, 166, 76, 51, 'container'],
    [1104, 2264, 260, 160, 94, 'warehouse'],
    [1718, 2260, 86, 86, 115, 'tower'],
    [2240, 1828, 98, 98, 120, 'tower'],
    [2695, 1820, 150, 150, 95, 'tank'],
    [2980, 1780, 130, 130, 88, 'tank'],
    [2890, 1490, 164, 74, 54, 'container'],
    [3540, 1510, 242, 146, 88, 'warehouse'],
    [3480, 1824, 132, 132, 100, 'tank'],
    [3730, 1824, 122, 122, 93, 'tank'],
    [2420, 2260, 256, 140, 98, 'warehouse'],
    [2990, 2250, 124, 124, 100, 'tank'],
    [3550, 2250, 112, 112, 108, 'tank']
  ].map(([x, y, w, h, height, kind]) => ({ x, y, w, h, height, kind }));

  // Three defensible approaches on the convoy grid. The guard can shoot
  // directly through each neck. Keep alternate routes open around the sides.
  const forts = [
    { id: 0, name: '断轨隘口', x: 760, y: 1080, front: { x: 760, y: 530 } },
    { id: 1, name: '沉船闸桥', x: 1500, y: 2060, front: { x: 950, y: 2060 } },
    { id: 2, name: '熔炉关', x: 3240, y: 920, front: { x: 3240, y: 370 } }
  ];
  for (const f of forts) {
    f.spawns = [];
    for (const depth of [0, -52, 52]) for (const lane of [0, -40, 40, -80, 80]) {
      const across = f.x !== f.front.x;
      f.spawns.push({ x: f.front.x + (across ? depth : lane), y: f.front.y + (across ? lane : depth) });
    }
  }
  // A wrecked train, a flooded lock and fractured reactor walls. Dimensions
  // drive collision, the tactical map and the 3D/Canvas meshes together.
  const fortWalls = [
    [0,610,835,700,972,62], [0,820,913,910,972,49],
    [1,1348,1736,1400,1996,28], [1,1324,2124,1400,2452,28],
    [2,3114,597,3180,805,53], [2,3300,597,3366,805,53]
  ].map(([fort,l,n,r,s,height]) => ({ fort, x:(l+r)/2, y:(n+s)/2, w:r-l, h:s-n, height }));

  function ramp(t) {
    return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  }

  // Wide terraces joined by smooth ramps, with a flat takeoff pad in the centre.
  function landscape(x, y) {
    const north = ramp((962 - y) / 342);
    const south = ramp((y - 1560) / 312);
    const west = ramp((1530 - x) / 432);
    const east = ramp((x - 2470) / 430);
    let level = 80 * north - 56 * south + 45 * west + 38 * east;
    // Local high ground overlooks a cutting rather than another flat road.
    // Blend back to grade before intersections and the central landing pad.
    if (x > 480 && x < 1040 && y > 530 && y < 1275) {
      const across = ramp((280 - Math.abs(x - 760)) / 220);
      level += across * (58 * ramp((195 - Math.abs(y - 1080)) / 175)
        - 33 * ramp((240 - Math.abs(y - 770)) / 230));
    } else if (x > 1110 && x < 1790 && y > 1750 && y < 2370) {
      const across = ramp((310 - Math.abs(y - 2060)) / 224);
      level += across * (65 * ramp((290 - Math.abs(x - 1500)) / 254)
        - 19 * ramp((130 - Math.abs(x - 1240)) / 130));
    } else if (x > 2940 && x < 3540 && y > 490 && y < 1150) {
      const across = ramp((300 - Math.abs(x - 3240)) / 228);
      level += across * (61 * ramp((230 - Math.abs(y - 920)) / 205)
        - 47 * ramp((180 - Math.abs(y - 670)) / 177));
    }
    return level;
  }

  // Apertures, the ward divider, cache pads and switches are shared with
  // navigation and both renderers. Keep clearance for a 39-radius pursuer.
  const wall = 12, side = 26, opening = 108;
  const roomNames = ['应急仓', '检修库', '隔离诊所', '中继库', '机务仓', '高架库',
    '电力仓', '转运库', '船材库', '集装仓', '油料仓', '船坞库'];
  const rooms = [], walls = [];
  const footprints = [...buildings, ...fortWalls].map(b => {
    const { x, y, w, h } = b, l = x - w / 2, r = x + w / 2, n = y - h / 2, s = y + h / 2;
    const box = { left: l, right: r, top: n, bottom: s };
    if (b.kind !== 'warehouse') {
      walls.push(box);
      return box;
    }
    const id = rooms.length + 1;
    const offset=id===5?28:id===12?40:0;
    const door={ x:x+offset, y:s, width:offset?96:opening };
    const cache={x:x+(id===3?56:id===5?-55:id===12?-57:0),y:y-(id===3?29:id===5?36:id===12?25:18)};
    const panel=id===5?{x:r+47,y,r:40}:{x:l+33,y:s+64,r:42};
    const room = { id, x, y, w, h, name: roomNames[id - 1], floor: landscape(x, y),
      door, cache, panel, wall, side };
    if(id===12)room.ladder={inside:{x:x+52,y:n+35,r:36},outside:{x:x+52,y:n-42,r:36}};
    rooms.push(room);
    box.room = room;
    const add = (left, top, right, bottom) => walls.push({ left, top, right, bottom });
    if(id===3){
      room.west={x:l,y,width:96};
      add(l,n,l+side,y-48);
      add(l,y+48,l+side,s);
      room.divider={left:x-7,top:n+wall,right:x+7,bottom:n+34};
      walls.push(room.divider);
    }else add(l, n, l + side, s);
    add(r - side, n, r, s);
    // Overlap the joins so a zero-radius sight ray cannot leak through a seam.
    add(l, n, r, n + wall);
    add(l, s - wall, door.x - door.width / 2, s);
    add(door.x + door.width / 2, s - wall, r, s);
    return box;
  });

  function roomAt(x, y) {
    for (const room of rooms) {
      if (Math.abs(x - room.x) <= room.w / 2 && Math.abs(y - room.y) <= room.h / 2) return room;
    }
    return null;
  }

  // Level foundations blend into the surrounding hills. Actors, furniture,
  // projectiles and the renderer use exactly the same floor height.
  function height(x, y) {
    const blend = 214;
    let surface = landscape(x, y);
    for (const room of rooms) {
      const dx = Math.abs(x - room.x) - room.w / 2;
      if (dx >= blend) continue;
      const dy = Math.abs(y - room.y) - room.h / 2;
      if (dy >= blend) continue;
      if (dx <= 0 && dy <= 0) return room.floor;
      // Fade only the correction at the closest point on the foundation.
      // Blending absolute heights would double the slope below a loading bay.
      const u = Math.max(0, dx), v = Math.max(0, dy);
      const edge = landscape(x - Math.sign(x - room.x) * u, y - Math.sign(y - room.y) * v);
      surface += (room.floor - edge) * (1 - ramp(Math.sqrt(u*u + v*v) / blend));
    }
    return surface;
  }

  function walkable(x, y, r = 18) {
    return x >= r && y >= r && x <= W - r && y <= H - r &&
      !walls.some(b => x > b.left - r && x < b.right + r && y > b.top - r && y < b.bottom + r);
  }

  // Project onto the nearest legal point in the union of the exterior,
  // central aisle and doorway. Resolving each jamb separately can trap actors
  // between two overlapping expanded wall rectangles at an inside corner.
  function fit(p, r = 18) {
    p.x = Math.max(r, Math.min(W - r, p.x));
    p.y = Math.max(r, Math.min(H - r, p.y));
    for (const b of footprints) {
      const l = p.x - b.left + r, t = p.y - b.top + r;
      const right = b.right - p.x + r, bottom = b.bottom - p.y + r;
      const min = Math.min(l, t, right, bottom);
      if (min <= 0) continue;
      let x = p.x, y = p.y;
      if (min === l) x = b.left - r;
      else if (min === right) x = b.right + r;
      else if (min === t) y = b.top - r;
      else y = b.bottom + r;
      if (b.room) {
        const {door,west,divider}=b.room;
        const top = b.top + wall + r, bottom = b.bottom - wall - r;
        if (top <= bottom) {
          let best=min*min;
          const project=(l,t,u,v)=>{
            if(l>u||t>v)return;
            const a=Math.max(l,Math.min(u,p.x)),z=Math.max(t,Math.min(v,p.y));
            const cost=(a-p.x)**2+(z-p.y)**2;
            if(cost<best){best=cost;x=a;y=z}
          };
          const left=b.left+side+r,right=b.right-side-r;
          const aisle=divider?divider.bottom+r:top;
          project(left,aisle,right,bottom);
          if(divider){
            project(left,top,divider.left-r,bottom);
            project(divider.right+r,top,right,bottom);
            const half=west.width/2-r;
            project(b.left-r,west.y-half,divider.left-r,west.y+half);
          }
          const gap=door.width/2-r;
          project(door.x-gap,aisle,door.x+gap,b.bottom+r);
        }
      }
      p.x = x; p.y = y;
    }
    return p;
  }

  // First intersection fraction with expanded footprints. Travel along a
  // boundary is allowed, so actors can slide past a corner without snagging.
  function trace(a, b, r = 0) {
    const dx = b.x - a.x, dy = b.y - a.y;
    let hit = 1;
    for (const wall of walls) {
      const l = wall.left - r, right = wall.right + r;
      if ((a.x <= l && b.x <= l) || (a.x >= right && b.x >= right)) continue;
      const t = wall.top - r, bottom = wall.bottom + r;
      if ((a.y <= t && b.y <= t) || (a.y >= bottom && b.y >= bottom)) continue;
      let enter = 0, exit = hit;
      if (dx) {
        enter = Math.max(enter, ((dx > 0 ? l : right) - a.x) / dx);
        exit = Math.min(exit, ((dx > 0 ? right : l) - a.x) / dx);
      }
      if (dy) {
        enter = Math.max(enter, ((dy > 0 ? t : bottom) - a.y) / dy);
        exit = Math.min(exit, ((dy > 0 ? bottom : t) - a.y) / dy);
      }
      if (enter < exit) hit = enter;
    }
    return hit;
  }

  function clear(a, b, r = 0) {
    return trace(a, b, r) === 1;
  }

  // A* on a visibility graph of building corners. Only build edges that are
  // actually explored. This keeps a direct chase cheap even on mobile.
  const graphs = new Map();
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function corners(r) {
    if (!graphs.has(r)) {
      const points = [];
      const pad = r + 7;
      for (const b of footprints) {
        for (const x of [b.left - pad, b.right + pad]) {
          for (const y of [b.top - pad, b.bottom + pad]) {
            if (walkable(x, y, r)) points.push({ x, y });
          }
        }
        if (b.room && pad < b.room.door.width / 2) {
          const {door,west,divider}=b.room;
          for (const dx of [-door.width / 2 + pad, door.width / 2 - pad]) {
            for (const y of [b.bottom + pad, b.bottom - wall - pad]) {
              const x = door.x + dx;
              if (walkable(x, y, r)) points.push({ x, y });
            }
          }
          if(west){
            for(const dy of [-west.width/2+pad,west.width/2-pad]){
              for(const x of [b.left-pad,b.left+side+pad]){
                if(walkable(x,west.y+dy,r))points.push({x,y:west.y+dy});
              }
            }
            for(const x of [divider.left-pad,divider.right+pad]){
              if(walkable(x,divider.bottom+pad,r))points.push({x,y:divider.bottom+pad});
            }
          }
        }
      }
      graphs.set(r, points);
    }
    return graphs.get(r);
  }

  function waypoint(from, to, r = 18) {
    // A large pursuer may be chasing a player pressed against a wall.
    const goal = fit({ x: to.x, y: to.y }, r);
    if (clear(from, goal, r)) return goal;
    const nodes = corners(r);
    const cost = new Float64Array(nodes.length).fill(Infinity);
    const score = new Float64Array(nodes.length).fill(Infinity);
    const first = new Int32Array(nodes.length);
    const seen = new Uint8Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!clear(from, n, r)) continue;
      first[i] = i;
      cost[i] = distance(from, n);
      score[i] = cost[i] + distance(n, goal);
    }
    while (true) {
      let best = Infinity, index = -1;
      for (let i = 0; i < nodes.length; i++) {
        if (!seen[i] && score[i] < best) { best = score[i]; index = i; }
      }
      if (index < 0) return goal;
      const n = nodes[index];
      if (clear(n, goal, r)) {
        const { x, y } = nodes[first[index]];
        return { x, y };
      }
      seen[index] = 1;
      if (!n.edges) {
        n.edges = [];
        for (let i = 0; i < nodes.length; i++) {
          if (index !== i && clear(n, nodes[i], r)) n.edges.push({ i, length: distance(n, nodes[i]) });
        }
      }
      for (const { i, length } of n.edges) {
        if (seen[i] || cost[index] + length >= cost[i]) continue;
        cost[i] = cost[index] + length;
        score[i] = cost[i] + distance(nodes[i], goal);
        first[i] = first[index];
      }
    }
  }

  return { W, H, height, zones, buildings, forts, fortWalls, rooms, roomAt, walkable, fit, trace, clear, waypoint };
});
