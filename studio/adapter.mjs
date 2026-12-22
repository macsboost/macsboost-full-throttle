// Rebuild the game from the exact 3.0.0 release without copying or changing
// the simulation and packed artwork. Usage: node adapter.mjs old/machine.json
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'

const original=JSON.parse(readFileSync(process.argv[2],'utf8'))
const digest=createHash('sha256').update(original.code).digest('hex')
if(original.version!=='3.0.0'||digest!=='f7b9a379f92301823743ee04e45e876c3a7cf456044a34bfb2f48a333954382b')
  throw Error('Expected the reviewed 3.0.0 MACSBOOST script.')
let code=original.code
function change(before,after){
  if(!code.includes(before)||code.indexOf(before)!==code.lastIndexOf(before))
    throw Error('Missing or ambiguous hook: '+before)
  code=code.replace(before,()=>after)
}

// The original Studio adapter rendered a full-screen close-up itself. Keep
// the unmodified solver, parts and drawing routines, and replace that adapter.
const start=code.indexOf('let i8=0;function EB(')
if(start===-1)throw Error('Missing the original Studio adapter')
const telemetry=code.slice(code.indexOf('B.telemetry={stage:',start),code.indexOf('function FB(',start)-1)
if(!telemetry.startsWith('B.telemetry=')||!telemetry.endsWith('chaseTime:RA}'))throw Error('Missing race telemetry')
code=code.slice(0,start)

// The same surface selection drives the host camera, part list and floor.
// A ball on the lift must clear the Summit floor before we switch to it.
// On a return the main table comes back as the upper wire leaves the tray.
change('w.level.stage){tw(w.level,v,h,T);return}',
  'w.deck=activeSurface(w.level),w.deck!=="main"){w.level.name=w.deck==="pump"?"lower":"upper";tw(w.level,v,h,T);return}')
change('n=D.deck||(E==="drop"?"lower":E==="lift"?D.transit<.6?"lower":"upper":D.fromDeck)','n=w.name')

// Decode the packed RGBA artwork only at startup. Avoid per-byte callbacks,
// an intermediate JavaScript array, and unused white vertex colors.
change('c8.colors=new Uint8Array(c8.positions.length).fill(255);function k8(w,B){return new B(Uint8Array.from(atob(w),f=>f.charCodeAt(0)).buffer)}',`
function k8(text,Type){
  if(typeof Uint8Array.fromBase64==="function")return new Type(Uint8Array.fromBase64(text).buffer)
  const binary=atob(text),bytes=new Uint8Array(binary.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
  return new Type(bytes.buffer)
}
`)

// Reuse the depth-buffered ski image between changes of pose. The physical
// ski model below remains independently animated every frame.
change('let sw=-1,bw=!1;function BB(w,B,f,I,D,E){if(i-sw>.045||e.over){sw=i;',`
let sw=-1,bw=false,drawnYaw=0,drawnPitch=0;
function BB(w,B,f,I,D,E){
 if(sw<0||e.over||i-sw>=.09||(i-sw>=.045&&(Math.abs(D-drawnYaw)>.015||Math.abs(E-drawnPitch)>.01))){
   sw=i;drawnYaw=D;drawnPitch=E;`)

// A cartridge always paints its own display inside the worker. Keep the
// original race drawing but drop the separate page's custom host callback.
change('if(G(0,0,1280,720,E),B.broadcast)B.broadcast(w,{t:T,dt:f,pos:r8,rank:O,speed:UA,leap:W,boost:N,end:R,turn:iA,storm:O===4,won:Y,victory:nA,replayAt:K8,idle:Q,xr:!!B.immersive});else{',
       'G(0,0,1280,720,E);{')

// Move the gimbal rearward so the banked tail clears the crossing wire.
// Victory lifts the same piston vertically while retaining its centerline.
change('y:190-(nA?118*Math.sin(Math.PI*(7-nA)/7):0)','y:144')
change('B.translate(228,190)','B.translate(228,144)')
const hardware=readFileSync(new URL('hardware.js',import.meta.url),'utf8')
const skin=readFileSync(new URL('finish.js',import.meta.url),'utf8')
const image=readFileSync(new URL('playfield.rgb',import.meta.url))
if(image.length!==1500000)throw Error('Use a 500 x 1000 RGB field')
const first=code.indexOf('let F=B.createLinearGradient(0,0,0,1e3)',code.indexOf('function $w('))
const end=code.indexOf('B=w}B.save(),B.drawImage(J8',first)
if(first<0||end<first)throw Error('Missing floor hook')
change(code.slice(first,end),'lakePrint(B,k8("'+image.toString('base64')+'",Uint8Array));')
change('N&&c(228,477,75,"#baff09a3"),H(M,"M123 493L137 452H332L318 493Z",4,N?f:I),T(x,228,480,23,ZA>0||EA?f:E,186)',
 'N&&c(228,799,49,"#baff09a3"),H(M,"M145 816L155 787H311L301 816Z",2,N?f:I),T(x,228,808,16,ZA>0||EA?f:E,140)')
change('M119 715H337L281 783H175Z','M120 719H336L278 782H178Z')
change('h(M,228,829,30,3,F),T("SAVE",228,835,16,F)','h(M,228,839,19,2,F),T("SAVE",228,843,12,F)')
change('v("#aaffff7f",228+z(F*16)*224','v("#aaffff34",228+z(F*16)*224')
change('h(f,Q,R,32+3*z(i*5))','h(M,Q,R,28,3,f)')
code+=skin

code+=`
function activeSurface(level){
  const ball=level.b
  if(!level.stage)return 'main'
  if(level.stage==='lift')return ball.z>=level.trays.upper.z+12?'summit':'pump'
  if(level.stage==='return'){
    if(ball.fromDeck==='lower')return 'pump'
    if(ball.x<74||ball.x>376||ball.y>420||ball.z<level.trays.upper.z+12)return 'main'
    return 'summit'
  }
  return level.stage==='upper'?'summit':'pump'
}

// The eight curved rails, accents and braces are shared with the gallery.
// Use the solver's post locations for load-bearing steel supports.
const supports=[]
for(const {hardware:{posts}} of qA.ramps){
  for(const {x,y,z} of posts){
    supports.push({shape:'cylinder',x,y,z:4.5,w:12,d:12,h:9,color:'#102943'})
    supports.push({shape:'cylinder',x,y,z:(z+21)/2,w:6,d:6,h:z+3,color:'#c6ecff'})
  }
}

${hardware}
let elapsed=0,lastDeck='',lastMessage='',lastScore=-1
function cartridge(dt,pad,game,screen,back){
  mw(dt,pad,game)
  const level=game.level,prior=game.telemetry
  const skiAngle=-.45+.32*iA+.055*Math.sin(i*2)
  if(game.deck==='main'){
    $w(screen)
    pw(screen,level)
    game.parts.push(...supports)
    PB(game,skiAngle,Math.sin(XA*Math.PI)*42+2*Math.sin(i*5)+(N?8:0))
    rig(game,game.parts.at(-1),AA,N)
    marineFinish(game,i)
    // Contact shadows anchor the rails and rubbers on the printed field.
    screen.save()
    screen.fillStyle='#00152f54'
    for(const p of game.parts)if(p.shape==='box'&&p.z<25&&p.h>9){
      screen.save()
      screen.translate(p.x+3,p.y+4)
      screen.rotate(p.angle||0)
      screen.fillRect(-p.w/2,-p.d/2,p.w,p.d)
      screen.restore()
    }
    screen.restore()
  }else{
    hw(screen,level)
    transitHardware(game)
  }

  // Sample peak speed on every simulation frame. Draw the race board at
  // 15 Hz during normal play and 30 Hz while aiming for the launch window.
  a8=Math.max(a8,UA)
  elapsed+=dt
  const refresh=EA&&AA>0?1/30:1/15
  const event=!prior||game.over||game.deck!==lastDeck||level.stage!==prior.stage||
    game.message!==lastMessage||game.score!==lastScore||prior.ready!==EA||prior.position!==O
  game.backDirty=event||elapsed+1e-8>=refresh
  if(game.backDirty){
    Zw(back,game,elapsed)
    elapsed=0
    lastDeck=game.deck
    lastScore=game.score
    lastMessage=game.message
  }
  ${telemetry.replaceAll('B.','game.').replace('skiAngle:D','skiAngle')}
}
return cartridge
})();
function frame(dt,pad,game,screen,back){run(dt,pad,game,screen,back)}
`
const spiral=readFileSync(new URL("guide.js",import.meta.url),"utf8").trim()
change("qA=new CA.Guide(","qA=new ("+spiral+")(")
new Script('"use strict";(function(){\n'+code+'\nreturn frame;\n})')
writeFileSync(new URL('game.js',import.meta.url),code)
console.log('Wrote',Buffer.byteLength(code),'bytes')
