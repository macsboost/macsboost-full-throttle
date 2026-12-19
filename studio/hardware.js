// Full Throttle Unlimited. Hardware in playfield millimeters.
// The simulation supplies the pose, wire paths, and moving switch positions.
const alloy='#b6d2e3',jetBlack='#09243b',aquaLight='#09ebf9',boostLight='#c2fa1a'
function fitting(list,shape,x,y,z,w,d,h,color,angle=0){
  list.push({shape,x,y,z,w,d,h,color,angle})
}
function strut(list,from,to,diameter,color){
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,plan=Math.hypot(dx,dy)
  list.push({shape:'rod',x:(to.x+from.x)/2,y:(to.y+from.y)/2,z:(to.z+from.z)/2,
    w:Math.hypot(plan,dz)+.5,d:diameter,h:diameter,angle:Math.atan2(dy,dx),
    pitch:Math.atan2(dz,plan),color})
}

// The two tower feet sit on the sides of the center jump. The jumping
// ball reaches z=49 at most. The lower ramp clears this 51–55 mm bridge.
for(const x of [204,252]){
  fitting(supports,'cylinder',x,257,27,8,8,54,alloy)
  fitting(supports,'ring',x,257,23,13,13,4,jetBlack)
  fitting(supports,'cylinder',x,257,52,11,11,4,boostLight)
}
fitting(supports,'box',228,257,53,56,9,4,alloy)
fitting(supports,'box',228,199.5,53,16,115,4,jetBlack)
for(const x of [222,234])fitting(supports,'rod',x,199.5,53,115,4,4,alloy,Math.PI/2)
fitting(supports,'cylinder',228,144,58,24,24,12,jetBlack)
fitting(supports,'ring',228,144,65,24,24,4,aquaLight)
fitting(supports,'ring',228,144,54,94,52,4,aquaLight)
for(const {hardware:{posts}} of qA.ramps)for(const p of posts)
  fitting(supports,'cylinder',p.x,p.y,p.z-1,12,12,3,aquaLight)

// Clear center for the ball and the illuminated jump arrows on the wood.
for(const x of [211,245])
  strut(supports,{x,y:350,z:1},{x,y:319,z:5},2.8,alloy)
fitting(supports,'box',228,319,4,36,3,2,aquaLight)
fitting(supports,'ring',370,534,3,45,45,4,aquaLight)

function rig(game,boat,charge,turbo){
  const list=game.parts,{time,turbine,countdown,victory,vault,flagLift}=game.mechanism
  const on=turbo||countdown||victory,accent=on?boostLight:aquaLight
  const bottom=boat.z-boat.h/2
  const length=bottom-61
  // A polished piston extends into the keel. The saddle remains attached
  // while the ski pitches, banks, jumps or rises for the finish.
  fitting(list,'cylinder',boat.x,boat.y,61+length/2,14,14,length+2,alloy)
  fitting(list,'cylinder',boat.x,boat.y,bottom-3,25,25,8,jetBlack)
  fitting(list,'ring',boat.x,boat.y,bottom-4,102,61,5,accent,boat.angle)
  fitting(list,'box',boat.x,boat.y,bottom-4,97,8,5,alloy,boat.angle)
  fitting(list,'box',boat.x,boat.y,bottom,52,26,10,jetBlack,boat.angle)
  fitting(list,'ring',boat.x,boat.y,bottom+2,45,33,5,accent,boat.angle)

  // The rubber plunger head travels 35 mm. The end nearest the lockdown
  // bar stays seated at 988 while the working end compresses against it.
  const front=909+35*charge
  fitting(list,'spring',478,(front+988)/2,11,19,988-front,19,alloy)
  fitting(list,'box',478,989,11,25,4,20,jetBlack)
  fitting(list,'ring',65,594,3.8,48,48,4,vault.length?boostLight:aquaLight)
  // Keep the reserve balls inside the cabinet, inboard of the outer wall.
  if(vault.length){
    fitting(list,'box',26,597,29,26,83,4,jetBlack)
    for(const x of [14,38])fitting(list,'rod',x,597,38,85,3,3,alloy,Math.PI/2)
    for(let j=0;j<vault.length;j++)fitting(list,'ball',26,624-27*j,43,24,24,24,'#f0ffff')
  }

  // The spindle and blades track the actual jet pump switch.
  fitting(list,'cylinder',274,366,36,8,8,10,alloy)
  for(let j=0;j<6;j++){
    const a=turbine+j*Math.PI/3
    fitting(list,'box',274+8*Math.cos(a),366+8*Math.sin(a),37,11,4,3,j%2?boostLight:alloy,a+.36)
  }
  if(flagLift>.01){
    const z=76+flagLift*(victory?149:85)
    for(const x of [128,328])fitting(list,'cylinder',x,75,z/2,5,5,z,alloy)
    fitting(list,'box',228,75,z,205,7,19,jetBlack)
    fitting(list,'box',228,75,z+10,205,8,3,boostLight)
    for(let j=0;j<8;j++)fitting(list,'box',140+j*25,79,z+(j%2?4:-4),24,2,8,'#ffffff')
  }
  // A few short, tapered wake streaks accompany the ski's printed wash.
  if(on||charge||game.started){
    for(let j=0;j<5&&list.length<192;j++){
      const u=(time*1.6+j*.2)%1
      const a=boat.angle+.22*Math.sin(j*37)
      const r=77+u*30
      fitting(list,'rod',boat.x-r*Math.cos(a),boat.y-r*Math.sin(a),
        bottom+7-76*Math.sin(boat.pitch)+17*u*(1-u),3+u*6,2,2,j%2?accent:'#eeffff',a)
    }
  }
}

// Sample the same centerline as the deck solver. Cache both rails while a
// transfer is active. The main return takes over at the common inlane.
const transitGuides=new Map()
function transitHardware(game){
  const path=game.level.wire
  if(!path||game.deck==='main')return
  if(!transitGuides.has(path)){
    const wires=[]
    for(const side of [-1,1]){
      let previous
      const steps=Math.ceil((path.length-1)/3)
      for(let j=0;j<=steps;j++){
        const k=Math.round(j*(path.length-1)/steps)
        const p=path[k],a=path[Math.max(0,k-1)],b=path[Math.min(k+1,path.length-1)]
        const dx=b.x-a.x,dy=b.y-a.y,r=Math.hypot(dx,dy)||1
        const next={x:p.x+side*8*dy/r,y:p.y-side*8*dx/r,z:p.z+1.5}
        if(previous)strut(wires,previous,next,3.4,side<0?alloy:aquaLight)
        previous=next
      }
    }
    transitGuides.set(path,wires)
  }
  game.parts.push(...transitGuides.get(path))
}
