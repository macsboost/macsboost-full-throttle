// pack.mjs
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { Script } from "node:vm";

// src/pinball.ts
function check(ok        ,reason       )            {
  if(!ok)throw Error('pinball: '+reason)
}
function object(raw        ,keys         ,path       ){
  check(raw&&typeof raw==='object'&&!Array.isArray(raw)&&
    (Object.getPrototypeOf(raw)===Object.prototype||Object.getPrototypeOf(raw)===null),path+' must be an object.')
  check(Object.keys(raw).every(k=>keys.includes(k)),'Unsupported field in '+path+'.')
  return raw                          
}
function range(value        ,min       ,max       ,path       ){
  check(typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max,
    path+' must be between '+min+' and '+max+'.')
  return value
}

// A small inline snapshot survives catalog compaction. Inspect the dimensions
// before letting the browser decode it. Only single-image simple WebP is allowed.
function thumbnail(input        ,attract        ){
  const prefix='data:image/webp;base64,'
  const max=attract?42000:32768
  check(typeof input==='string'&&input.startsWith(prefix)&&input.length<=max,
    'preview must be an embedded WebP data URI up to '+max+' characters.')
  const data=input.slice(prefix.length)
  check(data.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(data),'Invalid preview encoding.')
  const bytes=atob(data)
  const u16=(n       )=>bytes.charCodeAt(n)+256*bytes.charCodeAt(n+1)
  const u32=(n       )=>u16(n)+65536*u16(n+2)
  const chunk=u32(16)
  check(bytes.slice(0,4)==='RIFF'&&u32(4)+8===bytes.length&&bytes.slice(8,12)==='WEBP'&&
    chunk+20+chunk%2===bytes.length,'Invalid preview container.')
  const type=bytes.slice(12,16)
  const dims=u32(21)
  const valid=type==='VP8 '&&chunk>10&&bytes.slice(23,26)==='\x9d\x01\x2a'&&u16(26)===512&&u16(28)===512||
    type==='VP8L'&&chunk>5&&bytes.charCodeAt(20)===47&&(dims&16383)===511&&((dims>>>14)&16383)===511
  check(valid,'Use a 512 × 512 simple WebP preview without animation or metadata.')
  return input
}

function parsePinball(input        )               {
  const p=object(input,['version','shell','decks','rails','ramps','preview','attract'],'profile')
  check(p.version===1&&p.shell==='classic','Expected version 1 and shell "classic".')
  const result               ={version:1,shell:'classic'}
  if('decks' in p){
    check(Array.isArray(p.decks)&&p.decks.length<=8,'Expected up to 8 additional decks.')
    const seen=new Set(['main'])
    result.decks=Array.from(p.decks,(raw,i)=>{
      const path='decks['+i+']'
      const d=object(raw,['id','x','y','z','width','depth'],path)
      const id=d.id
      check(typeof id==='string'&&/^[a-z][a-z0-9_-]{0,23}$/.test(id)&&!seen.has(id),
        path+' needs a unique lowercase ID. The main deck is implicit.')
      seen.add(id)
      const width=range(d.width,48,500,path+'.width'),depth=range(d.depth,48,1000,path+'.depth')
      const x=range(d.x,width/2,500-width/2,path+'.x'),y=range(d.y,depth/2,1000-depth/2,path+'.y')
      return {id,x,y,z:range(d.z,-150,226,path+'.z'),width,depth}
    })
  }
  if('rails' in p){
    check(Array.isArray(p.rails)&&p.rails.length<=16,'Expected up to 16 rails.')
    let count=0
    result.rails=Array.from(p.rails,(raw,i)=>{
      const path='rails['+i+']'
      const r=object(raw,['points','radius','color'],path)
      const radius=range(r.radius,.5,8,path+'.radius')
      const color=r.color
      check(typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color),path+' needs a six-digit hex color.')
      check(Array.isArray(r.points)&&r.points.length>=2&&r.points.length<=128,
        path+' needs 2–128 [x,y,z] points.')
      count+=r.points.length
      check(count<=1024,'Use at most 1,024 rail points in total.')
      const points                      =[]
      for(const point of r.points){
        check(Array.isArray(point)&&point.length===3,path+' needs [x,y,z] triples.')
        const x=range(point[0],radius,500-radius,path+' x')
        const y=range(point[1],radius,1000-radius,path+' y')
        const z=range(point[2],-150+radius,250-radius,path+' z')
        const prev=points.at(-1)
        check(!prev||Math.hypot(prev[0]-x,prev[1]-y,prev[2]-z)>=.01,path+' has a zero-length segment.')
        points.push([x,y,z])
      }
      return {points,radius,color}
    })
  }
  if('attract' in p)check(p.attract===true&&'preview' in p,'attract must be true with a preview atlas.')
  if('ramps' in p){
    const rails=result.rails??[],used=new Set        ()
    check(Array.isArray(p.ramps)&&p.ramps.length<=8,'Expected up to eight pairs of ramp edges.')
    result.ramps=Array.from(p.ramps,(entry,i)                       =>{
      const path='ramps['+i+']'
      check(Array.isArray(entry)&&entry.length===3&&entry.every(Number.isInteger),path+' needs two rail indices and a bed length.')
      const [left,right,count]=entry
      for(const id of [left,right]){
        check(id>=0&&id<rails.length&&!used.has(id),path+' must reference distinct, unused rails.')
        used.add(id)
      }
      const a=rails[left].points,b=rails[right].points
      check(a.length===b.length&&count>=2&&count<=a.length,path+' needs matching stations and a valid bed length.')
      for(let j=0;j<a.length;j++){
        const width=Math.hypot(a[j][0]-b[j][0],a[j][1]-b[j][1])
        check(width>=28&&width<=100&&Math.abs(a[j][2]-b[j][2])<=6,path+' needs parallel ramp edges.')
        for(const [x,y,z] of [a[j],b[j]])
          check(x>=2.25&&x<=497.75&&y>=2.25&&y<=997.75&&z>=-132.7&&z<=245.75,path+' needs room for brackets and lights.')
      }
      return [left,right,count]
    })
  }
  if('preview' in p)result.preview=thumbnail(p.preview,p.attract===true)
  if(p.attract===true)result.attract=true
  // After normalization the profile is ASCII, so character and UTF-8 counts agree.
  check(JSON.stringify(result).length<=65536,'Keep the profile within 64 KiB for the gallery.')
  return result
}

// src/contact.ts
var BALL_RADIUS = 12;

// src/wireform.ts
var RETURN_APPROACH = [23, 322, 68];
var RETURN_KNOTS = [[25, 467, 56], [35, 570, 48], [68, 630, 41], [72, 666, 37], [72, 675, 36]];
var exit = RETURN_KNOTS.at(-1);
var penultimate = RETURN_KNOTS.at(-2);
var slope = (penultimate[2] - exit[2]) / (exit[1] - penultimate[1]);
var gravity = 9740;
function dropTime(speed) {
  const down = speed * slope;
  return 2 * exit[2] / (Math.sqrt(down * down + 2 * gravity * exit[2]) + down);
}
var railRadius = 1.9;
var runnerRadius = 1.45;
var runnerOffset = 8;
var shaftRadius = 3;
var footRadius = 6;
var footTop = 9;
var mouthWidth = 20;
var throat = mouthWidth - BALL_RADIUS - railRadius;
var footContact = Math.max(BALL_RADIUS + shaftRadius, footRadius + Math.sqrt(BALL_RADIUS * BALL_RADIUS - (BALL_RADIUS - footTop) ** 2));
var runnerDepth = Math.sqrt((BALL_RADIUS + runnerRadius) ** 2 - runnerOffset ** 2);

// src/decks.ts
var DECKS = { lower: { top: 362, z: -82 }, upper: { top: 85, z: 118 } };
var BRIDGE = { x: 225, y: 137, r: 29 };
function rails(top) {
  const points = [[135, 262], [93, 205], [93, 45], [132, 0], [318, 0], [357, 45], [357, 205], [315, 262]];
  return points.slice(1).map(([x, y], i) => [points[i][0], top + points[i][1], x, top + y]);
}
var bounds = { lower: rails(DECKS.lower.top), upper: rails(DECKS.upper.top) };
function makeDeckKit(deck, pair) {
  const { top } = DECKS[deck];
  const item = (x, y, r) => ({ x, y: top + y, r });
  const upper = deck === "upper";
  return {
    pops: pair.map(([x, y, r]) => item(x, y, r)),
    // These standups are flush with the long rails. Their radius is the
    // half-length of the active face along the rail.
    targets: [
      item(93, upper ? 80 : 70, 20),
      item(93, upper ? 165 : 130, 20),
      item(357, 70, 20),
      item(357, upper ? 135 : 175, 20)
    ],
    // The first lens sits beneath the incoming feed. A clean flip can
    // sweep the other two. These flush switches never deflect a shot.
    chase: (upper ? [277, 225, 173] : [173, 225, 277]).map((x) => item(x, 164, 15)),
    rolls: [173, 225, 277].map((x) => item(x, 200, 13))
  };
}
var kits = [
  {
    lower: makeDeckKit("lower", [[116, 199, 15], [289, 126, 15]]),
    upper: makeDeckKit("upper", [[142, 82, 15], [334, 188, 15]])
  },
  {
    lower: makeDeckKit("lower", [[119, 207, 15], [306, 124, 14]]),
    upper: makeDeckKit("upper", [[174, 113, 14], [323, 198, 14]])
  },
  {
    lower: makeDeckKit("lower", [[114, 190, 16], [270, 125, 16]]),
    upper: makeDeckKit("upper", [[149, 117, 16], [329, 194, 16]])
  },
  {
    lower: makeDeckKit("lower", [[121, 210, 14], [336, 123, 15]]),
    upper: makeDeckKit("upper", [[169, 96, 15], [333, 204, 14]])
  }
];
var samples = 8;
function track(knots, join) {
  const path = [], lengths = [];
  let distance = 0;
  for (let i = 0; i < knots.length - 1; i++) {
    const a = join && i === join.index ? join.prior : knots[Math.max(0, i - 1)];
    const b = knots[i], c = knots[i + 1], d = knots[Math.min(i + 2, knots.length - 1)];
    for (let j = i ? 1 : 0; j <= samples; j++) {
      const t = j / samples;
      const value = (k) => b[k] + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])));
      const p = { x: value(0), y: value(1), z: value(2) };
      const q = path[path.length - 1];
      if (q) distance += Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
      lengths.push(distance);
      path.push(p);
    }
  }
  return { path, lengths, distance };
}
var lift = track([
  [225, 470, -82],
  [281, 457, -59],
  [350, 422, -34],
  [387, 375, -19],
  [392, 311, 65],
  [387, 239, 114],
  [373, 196, 138],
  [338, 164, 148],
  [296, 171, 118]
]);
var exitSpeed = 440;
var flight = dropTime(exitSpeed);
function feed(approach, common) {
  const guide = track([...approach, ...common.slice(1)], { index: approach.length, prior: common[0] });
  return { ...guide, railEnd: (approach.length - 1) * samples };
}
var wire = feed([
  [225, 137, 118],
  [215, 136, 146],
  [181, 134, 161],
  [127, 116, 158],
  [79, 135, 154],
  [55, 198, 137],
  [25, 308, 109],
  [24, 410, 82]
], [RETURN_APPROACH, ...RETURN_KNOTS]);
var RETURN_RAIL_END = wire.railEnd;
var UPPER_KICKBACK = feed([
  [225, 423, 118],
  [230, 460, 110],
  [294, 512, 100],
  [354, 554, 87],
  [390, 595, 80]
], RETURN_KNOTS.slice(1).map(([x, y, z]) => [450 - x, y, z]));
var LIFT_PATH = lift.path;
var RETURN_PATH = wire.path;
var SPLIT_PATH = RETURN_PATH.map(({ x, y, z }) => ({ x: 2 * BRIDGE.x - x, y, z }));
var splitWire = { ...wire, path: SPLIT_PATH };

// src/chase.ts
var CHASE_PATHS = [
  [{ x: 131, y: 636, r: 18 }, { x: 178, y: 647, r: 18 }, { x: 225, y: 651, r: 18 }, { x: 272, y: 647, r: 18 }, { x: 319, y: 636, r: 18 }],
  [{ x: 350, y: 56, r: 16 }, { x: 254, y: 43, r: 16 }, { x: 158, y: 61.5, r: 16 }]
];
var LENGTHS = [CHASE_PATHS[0].length, CHASE_PATHS[1].length, 3, 3];
var bounds2 = CHASE_PATHS.map((path) => ({
  top: Math.min(...path.map((p) => p.y - p.r)),
  bottom: Math.max(...path.map((p) => p.y + p.r))
}));

// src/rides.ts
var names = ["Orbital Signal", "Loop the Limit", "Pearl Heist", "Skyline Express"];
var pi = Math.PI;
var smooth = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
function makeRide(layout) {
  const path = [{ x: 89, y: 300, z: 56 }], clock = [0];
  const exitSpeed2 = 610;
  let enter = 0, leave = 0, velocity = 740;
  function point([x, y, z], speed) {
    const p = path[path.length - 1];
    const dt = 2 * Math.hypot(x - p.x, y - p.y, z - p.z) / (velocity + speed);
    path.push({ x, y, z });
    clock.push(clock[clock.length - 1] + dt);
    velocity = speed;
  }
  function bend(a, b, c, endSpeed) {
    const { x, y, z } = path[path.length - 1], start = velocity;
    for (let i = 1; i <= 32; i++) {
      const t = i / 32, s = 1 - t;
      const at = (p, k) => p * s * s * s + 3 * a[k] * s * s * t + 3 * b[k] * s * t * t + c[k] * t * t * t;
      point([at(x, 0), at(y, 1), at(z, 2)], Math.sqrt(start * start * s + endSpeed * endSpeed * t));
    }
  }
  function carry(seconds, pose) {
    enter = path.length - 1;
    for (let i = 1; i <= 64; i++) {
      const t = i / 64, [x, y, z] = pose(t);
      path.push({ x, y, z });
      clock.push(clock[enter] + seconds * Math.acos(1 - 2 * t) / pi);
    }
    leave = path.length - 1;
  }
  if (layout === 0) {
    bend([86, 222, 81], [115, 222, 153], [115, 153, 112], 515);
    enter = path.length - 1;
    for (let i = 1; i <= 176; i++) {
      const t = i / 176, a = 2.4 * 2 * pi * t;
      const r = (42 - 23 * t) * (1 - smooth((t - 0.8) / 0.14));
      const drop = Math.max(0, (t - 0.94) / 0.06);
      point(
        [73 + r * Math.cos(a), 153 - r * Math.sin(a), 85 + 27 * (r / 42) ** 2 - 29 * drop * drop],
        515 - 260 * t + 345 * drop
      );
    }
    leave = path.length - 1;
    bend([73, 153, 40], [70, 181, 45], [51, 210, 54], 540);
    bend([32, 239, 63], [24, 271, 68], [23, 322, 68], exitSpeed2);
  } else if (layout === 1) {
    const boost = 1410;
    bend([86, 223, 60], [159, 178, 61], [77, 164, 61], boost);
    enter = path.length - 1;
    for (let i = 1; i <= 96; i++) {
      const t = i / 96, a = t * 2 * pi, rise = 47 * (1 - Math.cos(a));
      point([77 - 47 * Math.sin(a), 164 - 47 * t, 61 + rise], Math.sqrt(boost * boost - 2 * 6940 * rise));
    }
    leave = path.length - 1;
    bend([40, 111, 61], [27, 110, 34], [25, 146, 34], 910);
    bend([23, 182, 34], [23, 249, 68], [23, 322, 68], exitSpeed2);
  } else if (layout === 2) {
    bend([86, 244, 63], [120, 211, 74], [120, 171, 75], 0);
    carry(0.89, (t) => [70 + 50 * Math.cos(pi * t), 171 - 50 * Math.sin(pi * t), 75 + 10 * t + 59 * Math.sin(pi * t) ** 2]);
    bend([20, 226, 85], [24, 268, 68], [23, 322, 68], exitSpeed2);
  } else {
    bend([86, 239, 60], [112, 218, 68], [112, 171, 68], 0);
    carry(0.58, (t) => [112, 171, 68 + 88 * t]);
    bend([112, 96, 156], [38, 91, 151], [32, 156, 136], 525);
    bend([26, 221, 121], [24, 251, 68], [23, 322, 68], exitSpeed2);
  }
  return { name: names[layout], path, clock, first: 24, last: 56, enter, leave, exitSpeed: exitSpeed2 };
}
var RIDES = names.map((_, i) => makeRide(i));

// src/physics.ts
var STEP = 1 / 240;
var LAYOUTS = [
  {
    bumpers: [[137, 211, 26], [313, 211, 26], [225, 308, 29]],
    coreY: 157,
    spinner: [225, 479],
    portalY: [261, 261],
    bankOffset: 0,
    bankSlope: 0.12,
    upperOffset: 0,
    outlaneY: 668,
    rampX: 122,
    rampOffset: 0,
    rampTop: 155
  },
  {
    bumpers: [[122, 185, 24], [306, 217, 26], [170, 314, 24], [285, 337, 23]],
    coreY: 135,
    spinner: [268, 504],
    portalY: [250, 298],
    bankOffset: 17,
    bankSlope: 0.22,
    upperOffset: -13,
    outlaneY: 679,
    rampX: 112,
    rampOffset: 18,
    rampTop: 130
  },
  {
    bumpers: [[133, 233, 28], [320, 233, 28], [225, 360, 25], [225, 267, 18]],
    coreY: 141,
    spinner: [205, 476],
    portalY: [280, 280],
    bankOffset: 34,
    bankSlope: -0.08,
    upperOffset: 13,
    outlaneY: 648,
    rampX: 132,
    rampOffset: 16,
    rampTop: 164
  },
  {
    bumpers: [[115, 200, 22], [335, 200, 22], [176, 281, 25], [274, 281, 25], [225, 362, 19]],
    coreY: 146,
    spinner: [225, 516],
    portalY: [273, 256],
    bankOffset: 6,
    bankSlope: 0.045,
    upperOffset: 24,
    outlaneY: 693,
    rampX: 118,
    rampOffset: 28,
    rampTop: 132
  }
];

// src/machine.ts
var idPattern = /^[a-z0-9][a-z0-9_-]{0,47}$/;
var versionPattern = /^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$/;
var fields = [
  "schemaVersion",
  "engine",
  "version",
  "name",
  "derivedFrom",
  "discoverable",
  "layout",
  "primary",
  "secondary",
  "genre",
  "difficulty",
  "description",
  "special",
  "worlds",
  "missions",
  "missionOrder",
  "tuning"
];
function check2(pass, message) {
  if (!pass) throw new Error(message);
}
function record(v, path, allowed) {
  check2(v && typeof v === "object" && !Array.isArray(v), path + " must be a JSON object.");
  const prototype = Object.getPrototypeOf(v);
  check2(prototype === Object.prototype || prototype === null, path + " must be a plain JSON object.");
  for (const key of Object.keys(v)) {
    const label2 = /^[a-zA-Z0-9_-]{1,40}$/.test(key) ? key : "unknown field";
    check2(allowed.includes(key), path + " does not support " + label2 + ".");
  }
  return v;
}
function integer(v, min, max, path) {
  check2(
    typeof v === "number" && Number.isInteger(v) && v >= min && v <= max,
    path + " must be an integer from " + min + " to " + max + "."
  );
  return v;
}
function array(v, length, path) {
  check2(Array.isArray(v) && v.length === length, path + " must have " + length + " values.");
  return v;
}
function label(v, max, path) {
  check2(
    typeof v === "string" && v.trim().length > 0 && v.length <= max && !/[<>\p{Cc}\p{Cf}]|(?:https?:|javascript:|data:|www\.|\/\/)/iu.test(v),
    path + " must be plain text of 1\u2013" + max + " characters without links or markup."
  );
  return v.trim();
}
function color(v, path) {
  check2(typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v), path + " must be a six-digit hex color such as #00aaff.");
  return v;
}
function parseTuning(input, layout) {
  const raw = record(input, "tuning", ["bumpers", "spinner", "rampX", "rampOffset", "bankOffset"]);
  const result = {};
  const base = LAYOUTS[layout];
  if ("rampX" in raw) result.rampX = integer(raw.rampX, 110, 135, "tuning.rampX");
  if ("rampOffset" in raw) result.rampOffset = integer(raw.rampOffset, -28, 28, "tuning.rampOffset");
  if ("bankOffset" in raw) result.bankOffset = integer(raw.bankOffset, -28, 34, "tuning.bankOffset");
  if ("spinner" in raw) {
    const [x, y] = array(raw.spinner, 2, "tuning.spinner");
    result.spinner = [integer(x, 190, 270, "Spinner x"), integer(y, 470, 525, "Spinner y")];
  }
  if ("bumpers" in raw) {
    const items = raw.bumpers;
    check2(
      Array.isArray(items) && items.length >= 3 && items.length <= 5,
      "tuning.bumpers must have 3 to 5 [x, y, radius] entries."
    );
    result.bumpers = [];
    for (const [index, item] of items.entries()) {
      const path = "Bumper " + (index + 1);
      const triple = array(item, 3, path);
      const x = integer(triple[0], 112, 338, path + " x");
      const y = integer(triple[1], 180, 365, path + " y");
      const r = integer(triple[2], 18, 29, path + " radius");
      result.bumpers.push([x, y, r]);
    }
  }
  const spec = { ...base, ...result };
  for (const [i, [x, y, r]] of spec.bumpers.entries()) {
    const clear = (cx, cy, radius, other) => {
      check2(
        Math.hypot(x - cx, y - cy) >= r + radius,
        "Bumper " + (i + 1) + " needs more clearance from " + other + "."
      );
    };
    clear(225, spec.coreY, 39 + 26, "the core");
    for (let j = 0; j < i; j++) {
      const [bx, by, br] = spec.bumpers[j];
      clear(bx, by, br + 26, "bumper " + (j + 1));
    }
    for (const side of [-1, 1]) {
      const gateX = side === -1 ? spec.rampX - 20 : 450 - spec.rampX + 20;
      const gateY = 435 - side * spec.rampOffset;
      clear(225 + side * 26, spec.coreY + 51, 14, "a multiball exit");
      clear(side === -1 ? 65 : 386, spec.portalY[side === -1 ? 0 : 1], 31, "a portal");
      clear(gateX, gateY, 40 + 3 + 24, "a ramp gate");
    }
  }
  return result;
}
function parseMachine(input, id) {
  check2(typeof id === "string" && idPattern.test(id), "Invalid catalog ID.");
  if (input && typeof input === "object" && Object.hasOwn(input, "schemaVersion") && input.schemaVersion === 2) return parseCabinet(input, id);
  const raw = record(input, "machine.json", fields);
  check2(raw.schemaVersion === 1, "schemaVersion must be 1.");
  check2(raw.engine === "tilt-v1", "engine must be tilt-v1.");
  check2(typeof raw.version === "string" && versionPattern.test(raw.version), "version must be a release number such as 1.0.0.");
  const layout = integer(raw.layout, 0, 3, "layout");
  const difficulty = label(raw.difficulty, 8, "difficulty");
  check2(["Easy", "Medium", "Advanced", "Expert"].includes(difficulty), "Choose Easy, Medium, Advanced or Expert difficulty.");
  const machine = {
    id,
    layout,
    difficulty,
    version: raw.version,
    name: label(raw.name, 36, "name"),
    primary: color(raw.primary, "primary"),
    secondary: color(raw.secondary, "secondary"),
    genre: label(raw.genre, 24, "genre"),
    description: label(raw.description, 220, "description"),
    special: label(raw.special, 24, "special"),
    worlds: Array.from(array(raw.worlds, 6, "worlds"), (s, i) => label(s, 28, "World " + (i + 1))),
    missions: Array.from(array(raw.missions, 10, "missions"), (s, i) => label(s, 32, "Mission " + (i + 1))),
    art: "art/card" + layout + ".webp"
  };
  if ("derivedFrom" in raw) {
    check2(
      typeof raw.derivedFrom === "string" && idPattern.test(raw.derivedFrom) && raw.derivedFrom !== id,
      "derivedFrom must identify a different parent machine."
    );
    machine.derivedFrom = raw.derivedFrom;
  }
  if ("discoverable" in raw) {
    check2(typeof raw.discoverable === "boolean", "discoverable must be true or false.");
    machine.discoverable = raw.discoverable;
  }
  if ("missionOrder" in raw) {
    const order = Array.from(array(raw.missionOrder, 10, "missionOrder"), (n) => integer(n, 0, 9, "Mission index"));
    check2(new Set(order).size === 10 && order[9] === 9, "Use each mission index 0\u20138 once and finish with 9.");
    machine.missionOrder = order;
  }
  if ("tuning" in raw) machine.tuning = parseTuning(raw.tuning, layout);
  return machine;
}
function parseCabinet(input, id, listing = false) {
  const r = record(input, "machine.json", [...fields, "cabinet", "instructions", "code", "backglass", "cover", "controls", "pinball"]);
  check2(r.engine === "tilt-v2", "Version 2 uses engine tilt-v2.");
  check2(r.cabinet === "pinball" || r.cabinet === "upright", "Choose pinball or upright.");
  const standalone = "code" in r;
  check2(standalone || r.cabinet === "pinball", "Upright games need a program.");
  check2(!standalone || !("backglass" in r), "Draw directly on back in a standalone game.");
  function program(src) {
    if (listing) {
      check2(src === true, "Invalid catalog program marker.");
      return void 0;
    }
    check2(
      typeof src === "string" && /\bfunction\s+frame\s*\(/.test(src) && !src.includes("\0"),
      "Define function frame(dt,pad,game,screen,back,info) in the cartridge program."
    );
    return src;
  }
  const common = ["name", "primary", "secondary", "version", "description", "difficulty", "genre", "derivedFrom", "discoverable"];
  const base = { schemaVersion: 1, engine: "tilt-v1" };
  for (const k of common) if (k in r) base[k] = r[k];
  if (standalone) {
    for (const key of ["layout", "tuning", "missionOrder", "worlds", "missions", "special"]) check2(!(key in r), "Remove framework field " + key + " for standalone games.");
    base.layout = 3;
    base.special = "Free play";
    base.worlds = Array(6).fill("Arcade");
    base.missions = Array(10).fill("Play");
  } else for (const k of fields) if (k !== "engine" && k !== "schemaVersion" && k in r) base[k] = r[k];
  const m = parseMachine(base, id);
  m.cabinet = r.cabinet;
  if (standalone) m.code = program(r.code);
  else m.enhanced = true;
  if ("backglass" in r) m.backglass = program(r.backglass);
  if ("instructions" in r) m.instructions = label(r.instructions, 400, "instructions");
  if ("pinball" in r) {
    check2(standalone && r.cabinet === "pinball", "The pinball profile requires custom pinball code.");
    m.pinball = parsePinball(r.pinball);
  }
  if ("controls" in r) {
    check2(r.cabinet === "upright", "Stick controls are only available on upright cabinets.");
    const c = record(r.controls, "controls", ["style", "primary", "secondary"]);
    check2(c.style === "stick", "Set controls.style to stick or omit controls for a D-pad.");
    m.controls = { style: "stick", primary: label(c.primary, 8, "controls.primary"), secondary: label(c.secondary, 8, "controls.secondary") };
  }
  if ("cover" in r) {
    check2(typeof r.cover === "string" && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(r.cover), "Embed a PNG, WebP or JPEG cover.");
    m.art = m.cover = r.cover;
  }
  return m;
}

// pack.mjs
var here = (file) => new URL(file, import.meta.url);
var stat = (file) => lstatSync(here(file), { throwIfNoEntry: false });
var usage = "Run node pack.mjs to build, node pack.mjs --check to verify or node pack.mjs --release v1.0.0 to check a release.";
function insist(pass, message) {
  if (!pass) throw Error(message);
}
function read(file, max) {
  const entry = stat(file);
  insist(entry?.isFile(), file + " must be a regular file next to pack.mjs.");
  if (max !== void 0) insist(entry.size <= max, file + " exceeds the " + max + " byte limit.");
  const data = readFileSync(here(file));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    throw Error(file + " must use UTF-8 encoding.");
  }
}
function json(file) {
  const text = read(file);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw Error(file + " contains invalid JSON. " + error.message);
  }
}
function sources() {
  const m = json("cabinet.json");
  insist(m && typeof m === "object" && !Array.isArray(m), "cabinet.json must contain a JSON object.");
  insist(!("code" in m || "backglass" in m), "Move scripts out of cabinet.json into game.js or backglass.js.");
  const game = stat("game.js"), board = stat("backglass.js");
  insist(!(game && board), "Use only one script. Standalone games draw their own back display in game.js.");
  if (game || board) m[game ? "code" : "backglass"] = read(game ? "game.js" : "backglass.js").replaceAll("\r\n", "\n");
  return m;
}
function validate(m) {
  const machine = parseMachine(m, "validation");
  const source = machine.code || machine.backglass;
  if (!source) return;
  const filename = machine.code ? "game.js" : "backglass.js";
  try {
    new Script('"use strict";(function(){\n' + source + "\nreturn frame;\n})", { filename, lineOffset: -1 });
  } catch (error) {
    const line = error.stack?.split("\n")[0] || filename;
    throw Error(line + " \u2014 " + error.message);
  }
}
function pack() {
  const m = sources();
  validate(m);
  const packed = JSON.stringify(m), size = Buffer.byteLength(packed);
  const temporary = here(".machine-" + process.pid + ".tmp");
  writeFileSync(temporary, packed, { flag: "wx" });
  try {
    renameSync(temporary, here("machine.json"));
  } catch (error) {
    unlinkSync(temporary);
    throw error;
  }
  console.log("Packed " + m.name + " v" + m.version + " in " + size + " bytes. Playtest machine.json in Creator Studio.");
}
function verify(tag) {
  const m = json("machine.json");
  validate(m);
  if (stat("cabinet.json") || stat("game.js") || stat("backglass.js")) {
    const edited = sources();
    validate(edited);
    const saved = { ...m };
    for (const key of ["code", "backglass"]) if (key in saved) saved[key] = saved[key].replaceAll("\r\n", "\n");
    insist(isDeepStrictEqual(edited, saved), "machine.json differs from the source files. Run node pack.mjs and commit the new machine.json.");
  }
  if (tag !== void 0) {
    insist(tag === m.version || tag === "v" + m.version, "The release tag must match version in machine.json. Use v" + m.version + ".");
    insist(m.discoverable !== false, "Set discoverable to true to submit this release.");
    if (stat(".tilt-claim")) {
      const claim = read(".tilt-claim", 128).trim();
      insist(claim.length && !/\s/.test(claim), "Put only the current claim code in .tilt-claim.");
    } else console.log("First submission? Add your current .tilt-claim before tagging. Verified owners may omit it.");
    console.log("Only Tilt Arcade can verify ownership and review a submission. Nothing was published.");
  }
  console.log("Checked " + m.name + " v" + m.version + " \xB7 " + stat("machine.json").size + " bytes. No game code ran.");
}
try {
  const args = process.argv.slice(2);
  if (!args.length) pack();
  else if (args.length === 1 && args[0] === "--help") console.log(usage);
  else if (args.length === 1 && args[0] === "--check") verify();
  else if (args.length === 2 && args[0] === "--release") verify(args[1]);
  else throw Error(usage);
} catch (error) {
  console.error("Cabinet check failed. " + error.message);
  process.exitCode = 1;
}
