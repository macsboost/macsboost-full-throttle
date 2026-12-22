// Run on the local MACSBOOST project with Node 22 or later.
// The mock canvases let us exercise the actual solver and host packet protocol
// without a WebGL context. This script runs only the project's own program.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'

const code=readFileSync(new URL('game.js',import.meta.url),'utf8')
const noop=()=>{}
class Canvas {
  constructor(width,height){this.width=width;this.height=height}
  getContext(){
    return new Proxy({
      canvas:this,fillCount:0,
      fillRect(){this.fillCount++},
      createLinearGradient(){return {addColorStop:noop}},
      createRadialGradient(){return {addColorStop:noop}},
      createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}}
    },{get:(context,field)=>field in context?context[field]:noop})
  }
}
class Path {}
const levels=new Map([['main',0],['pump',-82],['summit',118]])
const decode=process.env.TILT_PROTOCOL?(await import(process.env.TILT_PROTOCOL)).decodeFrame:null
function cabinet(){
  const frame=Function('OffscreenCanvas','Path2D','"use strict";\n'+code+'\nreturn frame')(Canvas,Path)
  const field=new Canvas(500,1000).getContext(),back=new Canvas(1280,720).getContext()
  const game={score:0,started:false,over:false,deck:'main',sound(){},message:'',parts:[]}
  const pad={a:false,b:false,left:false,right:false,power:0}
  let frames=0,draws=0,peak=0,loaded=false
  const seen=[]
  function tick(input={},dt=1/60){
    const before=back.fillCount,score=game.score
    game.backDirty=true
    frame(dt,{...pad,...input},game,field,back)
    assert.equal(game.backDirty,back.fillCount>before)
    if(game.backDirty)draws++
    if(!frames||game.over||seen.at(-1)!==game.deck||score!==game.score)assert.ok(game.backDirty)
    if(seen.at(-1)!==game.deck)seen.push(game.deck)
    frames++
    assert.ok(levels.has(game.deck))
    assert.ok(game.score>=score&&Number.isSafeInteger(game.score))
    assert.ok(game.parts.length<=192)
    assert.equal(game.parts.filter(p=>p.shape==='model').length,game.deck==='main'?1:0)
    peak=Math.max(peak,game.parts.length)
    for(const p of game.parts){
      assert.ok([p.x,p.y,p.z,p.w,p.d,p.h].every(Number.isFinite))
      if(p.shape==='ball'){
        assert.equal(p.w,24)
        assert.equal(p.d,24)
        assert.equal(p.h,24)
        // The scoop and marina intentionally sink a captured ball into the main table.
        const pocket=game.deck==='main'&&game.mechanism.balls.some(b=>b.x===p.x&&b.y===p.y&&b.pocket>game.mechanism.time)
        assert.ok(p.z>=levels.get(game.deck)+(pocket?0:12)-1e-6,'Ball below '+game.deck+': '+p.z)
      }
    }
    if(decode){
      const pkt=decode({...game,model:loaded?undefined:game.model,notes:[]},'pinball',loaded,['pump','summit'])
      assert.equal(pkt.deck,game.deck)
      assert.equal(pkt.parts.length,game.parts.length)
    }
    loaded ||= !!game.model
  }
  function until(check,n=180){
    while(!check()&&n-->0)tick()
    assert.ok(check(),JSON.stringify([game.level.stage,game.level.b]))
  }
  function shoot(x,y,vx,vy,input={}){
    Object.assign(game.level.b,{x,y,vx,vy})
    tick(input,1/120)
  }
  function launch(){
    tick({a:true,power:.65})
    tick()
    assert.equal(game.started,true)
    assert.equal(game.telemetry.perfectStart,true)
  }
  function stats(){return {frames,draws,peak,seen,score:game.score}}
  return {game,tick,until,shoot,launch,seen,stats}
}

test('Original 3D ski, independent back display cadence, launch and simultaneous flippers',()=>{
  const {game,tick,launch,stats}=cabinet()
  for(let i=0;i<60;i++)tick()
  assert.equal(stats().draws,15)
  assert.ok(game.model.positions.length>10000)
  assert.equal(game.model.texels.length,1024*512*4)
  assert.equal(game.deck,'main')
  assert.equal(game.started,false)
  launch()
  const before=game.parts.filter(p=>p.shape==='box'&&p.w===88).map(p=>p.angle)
  for(let n=0;n<8;n++)tick({left:true,right:true})
  const after=game.parts.filter(p=>p.shape==='box'&&p.w===88).map(p=>p.angle)
  assert.notDeepEqual(after,before)
  assert.ok(game.score>=10000)
})

test('Three serves, final display and no stale state on restart',()=>{
  const {game,stats,tick}=cabinet()
  for(let i=0;i<3300&&!game.over;i++){
    const a=!!game.telemetry?.ready&&game.telemetry.power<.65
    tick({a},.05)
  }
  assert.ok(game.over)
  assert.equal(game.telemetry.ballNo,3)
  assert.equal(game.deck,'main')
  assert.ok(game.score>0)
  assert.ok(game.backDirty)
  console.log('Completed game',stats())
  const next=cabinet()
  next.tick()
  assert.equal(next.game.score,0)
  assert.equal(next.game.telemetry.ballNo,1)
  assert.equal(next.game.over,false)
})

for(const route of ['pump miss','summit miss','left lock','right lock']){
  test('Native deck coordinates and camera restoration on '+route,()=>{
    const {game,tick,launch,until,shoot,seen,stats}=cabinet()
    launch()
    const ball=game.level.b
    ball.gated=true
    shoot(104,480,0,600)
    shoot(352,480,0,600)
    assert.equal(game.level.banks,3)
    shoot(228,323,0,-1000)
    assert.equal(game.level.stage,'drop')
    until(()=>game.level.stage==='lower')
    assert.equal(game.deck,'pump')
    assert.equal(ball.z,-70)
    assert.equal(game.parts.find(p=>p.shape==='ball').z,-70)
    for(let n=0;n<8;n++)tick({left:true,right:true})
    assert.ok(game.level.flips[0].angle<0&&game.level.flips[1].angle>Math.PI)
    for(const x of [173,225,277])shoot(x,526,0,250)
    assert.equal(game.level.lamps.chaseStep,3)
    if(route==='pump miss')shoot(225,689,0,500)
    else{
      shoot(161,458,0,-680)
      shoot(289,458,0,-680)
      assert.equal(game.level.stage,'lift')
      assert.ok(game.parts.some(p=>p.shape==='rod'&&Number.isFinite(p.pitch)))
      until(()=>game.level.stage==='upper')
      assert.equal(game.deck,'summit')
      assert.equal(game.parts.find(p=>p.shape==='ball').z,130)
      if(route==='summit miss')shoot(225,412,0,500)
      else{
        const score=game.score
        shoot(225,168,0,-720,{right:route==='right lock'})
        assert.equal(ball.returnWin,true)
        assert.equal(game.score-score,75000)
      }
    }
    assert.equal(game.level.stage,'return')
    until(()=>!game.level.stage)
    assert.equal(game.deck,'main')
    assert.equal(game.telemetry.ballNo,1)
    assert.equal(game.mechanism.balls.length,route.endsWith('lock')?3:1)
    assert.deepEqual(seen,route==='pump miss'?['main','pump','main']:['main','pump','summit','main'])
    console.log(route,stats())
  })
}

test('Ski stays seated on its lift and the launch spring compresses from the front',()=>{
  const {game,tick}=cabinet()
  tick()
  const spring=()=>game.parts.find(p=>p.shape==='spring')
  const resting=spring().d
  for(let i=0;i<100;i++){
    tick({a:i<40,power:i<40?.65:0})
    const boat=game.parts.find(p=>p.shape==='model')
    const lift=game.parts.find(p=>p.shape==='cylinder'&&p.w===14&&p.x===228&&p.y===144)
    assert.equal(boat.x,lift.x)
    assert.equal(boat.y,lift.y)
    assert.ok(Math.abs(lift.z+lift.h/2-(boat.z-boat.h/2+1))<1e-6)
    assert.equal(spring().y+spring().d/2,988)
    if(i===39)assert.ok(spring().d<resting)
  }
})

test('Catalog listing fits the registry including JSONB separators',()=>{
  const data=readFileSync(new URL('machine.json',import.meta.url))
  const entry={...JSON.parse(data),code:true,externalMachine:{bytes:data.length,sha256:'0'.repeat(64)}}
  // Overestimate spaces by also counting punctuation inside text fields.
  const text=JSON.stringify(entry).replace(/[:,]/g,'$& ')
  const bytes=Buffer.byteLength(text)
  assert.ok(bytes<=65536,'Catalog needs '+bytes+' bytes')
})
test('Whirlpool captures a left ramp shot for two full turns and feeds the right inlane',()=>{
 const {game,tick,launch}=cabinet()
 tick();launch()
 const b=game.mechanism.balls[0]
 Object.assign(b,{x:124,y:385,z:12,vx:0,vy:-1780,gated:true})
 tick({},1/120)
 assert.equal(b.ramp,0)
 let angle=0,prev,highest=0
 for(let i=0;i<300&&b.ramp===0;i++){
   tick()
   highest=Math.max(highest,b.z)
   if(b.y>=398&&b.z>60){
     const a=Math.atan2(b.y-481,b.x-352)
     if(prev!==undefined)angle+=Math.atan2(Math.sin(a-prev),Math.cos(a-prev))
     prev=a
   }
 }
 assert.ok(angle>Math.PI*4,String(angle))
 assert.ok(highest>135&&b.ramp===-1&&Math.abs(b.x-388)<5&&b.y>675)
})

const Guide=Function('return '+readFileSync(new URL('guide.js',import.meta.url),'utf8').trim())()
const guide=new Guide(()=>{})
const rails=JSON.parse(readFileSync(new URL('cabinet.json',import.meta.url))).pinball.rails.map(r=>r.points)
test('Both raised ramps and accent lines use matching stations within the gallery budget',()=>{
 assert.equal(rails.length,14)
 assert.ok(rails.flat().length<=1024)
 for(const pts of rails)assert.ok(pts.length<=128)
 for(const id of [1,4,8,11]) {
   assert.equal(rails[id].length,rails[id+1].length)
   assert.equal(rails[id].length,rails[id-1].length)
   for(const [i,[x,y,z]] of rails[id].entries()){
     const [u,v,w]=rails[id+1][i]
     assert.equal(x,u);assert.equal(y,v);assert.ok(Math.abs(z-w-3)<1e-8)
   }
 }
 for(const id of [1,8])for(const [i,[x,y,z]] of rails[id].entries()){
   const [u,v,w]=rails[id+3][i]
   assert.ok(Math.hypot(x-u,y-v)>=31.98);assert.equal(z,w)
 }
})

test('Position and velocity are continuous at every guide join in both directions',()=>{
 for(const [ramp,{lengths}] of guide.ramps.entries()){
   for(const trackSpeed of [750,-650])for(const d of lengths.slice(1,-1)){
     const samples=[-1e-6,1e-6].map(delta=>{
       const b={ramp,distance:d+delta,trackSpeed}
       guide.positionOnTrack(b,0)
       assert.equal(b.trackSpeed,trackSpeed)
       return b
     })
     const [a,b]=samples
     assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.000003)
     assert.ok(Math.hypot(a.vx-b.vx,a.vy-b.vy)<.001)
   }
 }
})

test('All 4,682 speeds return or clear the crest without a magnetic speed jump',()=>{
 for(const ramp of [0,1]){
   let first=0,worst=0
   for(let speed=260;speed<=2600;speed++){
     const b={distance:0,trackSpeed:speed,ramp}
     let n=0
     while(b.ramp>=0&&n++<2400){
       const before=b.trackSpeed
       guide.followTrack(b,1/480)
       if(b.trackSpeed!==undefined)worst=Math.max(worst,Math.abs(b.trackSpeed-before))
     }
     assert.equal(b.ramp,-1,'Stalled at '+speed)
     if(b.y>675){
       first||=speed
       assert.equal(b.x,ramp?68:388);assert.ok(b.y<745)
     }else{
       assert.equal(first,0);assert.equal(b.y,380)
     }
   }
   console.log('Ramp',ramp,'first clear',first,'max step Δv',worst,'mm/s')
   assert.ok(first>=1000&&first<1400)
   assert.ok(worst<50)
 }
})
