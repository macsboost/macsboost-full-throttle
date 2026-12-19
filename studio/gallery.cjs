// Offline gallery capture for the local MACSBOOST project. Run with Node.js 24,
// @napi-rs/canvas and a trusted, locally built cartridge: node gallery.cjs ./machine.json
// This is an offline build step. The gallery itself loads only the WebP and paths.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const {createCanvas,loadImage,Path2D}=require('@napi-rs/canvas')
const proto=Object.getPrototypeOf(createCanvas(10,10).getContext('2d')),font=Object.getOwnPropertyDescriptor(proto,'font')
Object.defineProperty(proto,'font',{...font,set(v){font.set.call(this,v.replace('1000 ','900 ').replace('sans-serif','DejaVu Sans'))}})
const machine=JSON.parse(fs.readFileSync(process.argv[2]||'./machine.json','utf8'))
assert.equal(machine.name,'MACSBOOST Full Throttle Unlimited')
const source=machine.code
const step=vm.runInNewContext(source+';frame',{Path2D,OffscreenCanvas:function(w,h){return createCanvas(w,h)},atob})
const field=createCanvas(500,1000),glass=createCanvas(1280,720)
const game={started:false,over:false,score:0,sound(){},parts:[],message:'',deck:'main',backDirty:true}
const pad={left:false,right:false,up:false,down:false,a:false,b:false,power:0}
const c=field.getContext('2d'),back=glass.getContext('2d')
step(1/60,pad,game,c,back)
const rails=[]
const xyz=({x,y,z})=>[x,y,z].map(n=>+n.toFixed(2))
for(const {hardware:{frames,guard}} of game.mechanism.guide.ramps){
  for(const side of [-1,1]){
    rails.push({points:frames.map(f=>xyz(f.at(side*f.runningWidth,f.runner))),radius:1.45,color:'#8ab6d1'})
    rails.push({points:frames.map(f=>xyz(f.at(side*f.width,f.bed+12))),radius:1.9,color:'#d0ecfa'})
    const accents=frames.filter((_,i)=>i%3===0||i===frames.length-1)
    rails.push({points:accents.map(f=>xyz(f.at(side*f.width,f.bed+9))),radius:.75,color:'#00f4fa'})
  }
  if(guard.length)rails.push({points:guard.map(xyz),radius:1.9,color:'#d0ecfa'})
}
console.log('paths',rails.length,rails.reduce((n,r)=>n+r.points.length,0))
assert.equal(rails.length,14)
const shapes=[...game.parts].sort((a,b)=>(a.z+a.h/2)-(b.z+b.h/2))
assert.ok(shapes.length>0&&shapes.length<=192)
assert.equal(shapes.filter(p=>p.shape==='model').length,1)
function span(p){
 return p.shape==='rod'?Math.abs(Math.cos(p.pitch||0))*p.w+Math.abs(Math.sin(p.pitch||0))*p.h:p.w
}
function outline(p,offset=0){
 const w=span(p)+offset,d=p.d+offset
 c.beginPath()
 if(p.shape==='box'||p.shape==='rod')c.roundRect(-w/2,-d/2,w,d,Math.min(p.shape==='rod'?d/2:2,w/2,d/2))
 else {
   c.ellipse(0,0,w/2,d/2,0,0,Math.PI*2)
   if(p.shape==='ring'){
     c.moveTo(w*.42,0)
     c.ellipse(0,0,w*.42,d*.42,0,0,Math.PI*2,true)
   }
 }
}
for(const p of shapes.filter(p=>p.shape!=='model'&&p.shape!=='spring'&&p.h>6)){
 c.save();c.translate(p.x+3,p.y+4);c.rotate(p.angle||0)
 c.shadowColor='#030d24';c.shadowBlur=7;c.fillStyle='#00122491';outline(p,1)
 c.fill();c.restore()
}
for(const p of shapes){
 if(p.shape==='model')continue
 c.save();c.translate(p.x,p.y);c.rotate(p.angle||0)
 const {d,color}=p,w=span(p)
 const steel=color==='#bddeea'||p.shape==='rod'&&color==='#c6ecff'
 const chromium=['#59839a','#d8edfb','#ffffff','#82acbf','#36566f']
 if(p.shape==='spring'){
   c.lineCap='round'
   for(const [stroke,thick] of [['#08223e',3.5],[color,2]]){
     c.beginPath()
     for(let n=0;n<=160;n++){
       const x=Math.sin(n*Math.PI/8)*(w-2)/2,y=d*(n/160-.5)
       if(!n)c.moveTo(x,y)
       else c.lineTo(x,y)
     }
     c.strokeStyle=stroke;c.lineWidth=thick;c.stroke()
   }
 }else if(p.shape==='box'||p.shape==='rod'){
  if(p.h>6){
   outline(p,1.9);c.fillStyle='#041325';c.fill()
  }
  const across=d>w
  const shine=across?c.createLinearGradient(-w/2,0,w/2,0):c.createLinearGradient(0,-d/2,0,d/2)
  outline(p)
  if(steel){
   chromium.forEach((s,i)=>shine.addColorStop(i/4,s))
   c.fillStyle=shine;c.fill()
  }else{
   c.fillStyle=color;c.fill()
   ;['#ffffff45','#ffffff00','#00000000','#00000062'].forEach((s,i)=>shine.addColorStop(i/3,s))
   c.fillStyle=shine;c.fill()
  }
 }else if(p.shape==='ball'){
  const grad=c.createRadialGradient(-4,-5,0,-.1,-.5,12)
  ;[[0,'#fff'],[.28,'#e8ffff'],[.53,'#7c9caa'],[.62,'#132746'],[.8,'#c1e4ff'],[1,'#5b7895']].forEach(([t,s])=>grad.addColorStop(t,s))
  outline(p);c.fillStyle=grad;c.fill()
 }else{
  const gloss=c.createRadialGradient(-w*.16,-d*.2,0,-w*.03,-d*.03,w*.5)
  ;['#ffffff47','#ffffff08','#00000000','#00000054'].forEach((s,i)=>gloss.addColorStop(i/3,s))
  outline(p);c.fillStyle=color;c.fill();c.fillStyle=gloss;c.fill()
 }
 c.restore()
}
// Pose the same textured jet ski at its launch angle. Project the original
// triangles into the floor space and sample its wrapped material at each UV.
function ski(p,model){
 const {positions:v,indices:f,uvs:uv,texels:tex}=model
 const W=560,H=360,s=2.8
 const sprite=createCanvas(W,H),ctx=sprite.getContext('2d')
 const output=ctx.createImageData(W,H),rgba=output.data,zbuf=new Float32Array(W*H).fill(-1e6)
 const ext=[0,1,2].map(n=>{let lo=Infinity,hi=-Infinity;for(let i=n;i<v.length;i+=3){lo=Math.min(lo,v[i]);hi=Math.max(hi,v[i])}return x=>(x-(lo+hi)*.5)/(hi-lo)})
 const {sin,cos}=Math,roll=p.roll||0,yaw=-(p.angle||0),pitch=p.pitch||0
 const coords=[]
 for(let i=0;i<v.length;i+=3){
  const x=ext[0](v[i])*p.w,y=ext[1](v[i+1])*p.h,z=ext[2](v[i+2])*p.d
  const a=y*cos(roll)-z*sin(roll),b=y*sin(roll)+z*cos(roll)
  const X=x*cos(pitch)-a*sin(pitch),Y=x*sin(pitch)+a*cos(pitch)
  const u=X*cos(yaw)+b*sin(yaw),r=b*cos(yaw)-X*sin(yaw)
  coords.push([W/2+u*s,H/2+(r*.85-Y*.52)*s,Y*.85+r*.52])
 }
 for(let i=0;i<f.length;i+=3){
  const ia=f[i],ib=f[i+1],ic=f[i+2],[x0,y0,z0]=coords[ia],[x1,y1,z1]=coords[ib],[x2,y2,z2]=coords[ic]
  const u=x1-x0,v=y1-y0,w=z1-z0,a=x2-x0,b=y2-y0,d=z2-z0
  const nx=v*d-w*b,ny=w*a-u*d,nz=u*b-v*a
  if(Math.abs(nz)<1e-5)continue
  const shade=.77+.55*Math.abs((nx*.45-ny*.57+nz*.8)/Math.hypot(nx,ny,nz))
  const left=Math.max(0,Math.ceil(Math.min(x0,x1,x2))),right=Math.min(W-1,Math.max(x0,x1,x2))
  const top=Math.max(0,Math.ceil(Math.min(y0,y1,y2))),bottom=Math.min(H-1,Math.max(y0,y1,y2))
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
   const m=((x-x0)*b-(y-y0)*a)/nz,n=(u*(y-y0)-v*(x-x0))/nz,r=1-m-n
   if(Math.min(m,n,r)<-.00001)continue
   const k=x+y*W,z=z0+m*w+n*d
   if(z<zbuf[k])continue
   zbuf[k]=z
   const sample=(t,size)=>Math.round((r*uv[ia*2+t]+m*uv[ib*2+t]+n*uv[ic*2+t])*(size-1))
   const idx=4*(sample(0,1024)+1024*sample(1,512))
   for(let channel=0;channel<3;channel++)rgba[k*4+channel]=shade*tex[idx+channel]+4
   rgba[k*4+3]=255
  }
 }
 ctx.putImageData(output,0,0)
 c.save()
 c.shadowColor='#021623';c.shadowBlur=12;c.shadowOffsetY=9;c.shadowOffsetX=3
 c.drawImage(sprite,p.x-W/(2*s),p.y-H/(2*s),W/s,H/s)
 c.restore()
}
ski(shapes.find(p=>p.shape==='model'),game.model)
const atlas=createCanvas(512,512),ctx=atlas.getContext('2d')
ctx.fillStyle='#031723';ctx.fillRect(0,0,512,512)
ctx.imageSmoothingQuality='high'
ctx.drawImage(field,0,0,250,500)
ctx.drawImage(glass,256,0,256,144)
// Each cell covers the same 128×72 pixels in the original 256×144
// display. Keep its edges continuous where the wake meets the static image.
const still=ctx.getImageData(316,37,128,72)
const cell=n=>[256+n%2*128,144+Math.floor(n/2)*72]
// Prefilter the moving layer only, leaving the table and labels sharp.
const filter=createCanvas(112,63),sample=filter.getContext('2d')
sample.imageSmoothingQuality='high'
for(let n=0;n<10;n++){
  // Real idle animation, sampled across a turn of the original ski.
  // A short blend around the edges keeps the HUD and the waterline fixed.
  if(n>0)for(let i=0;i<2;i++){
    game.backDirty=true
    step(1/15,pad,game,c,back)
  }
  assert.ok(game.backDirty)
  const [x,y]=cell(n)
  sample.drawImage(glass,300,185,640,360,0,0,112,63)
  ctx.drawImage(filter,x,y,128,72)
  const current=ctx.getImageData(x,y,128,72)
  for(let j=0;j<72;j++)for(let i=0;i<128;i++){
    const a=Math.min(1,i/6,(127-i)/6,j/4,(71-j)/2)
    if(a===1)continue
    const k=(j*128+i)*4
    for(let channel=k;channel<k+3;channel++)
      current.data[channel]=still.data[channel]*(1-a)+current.data[channel]*a
  }
  ctx.putImageData(current,x,y)
}
if(process.env.PREVIEW)fs.writeFileSync('uncompressed.png',atlas.toBuffer('image/png'))
function encode(quality){
 const src=atlas.toBuffer('image/webp',quality),at=src.indexOf('VP8 ')
 assert.ok(at>=12)
 const bytes=Buffer.concat([src.subarray(0,12),src.subarray(at)])
 bytes.writeUInt32LE(bytes.length-8,4)
 return bytes
}
async function write(){
 // 32,200 characters, leaving room for cover, rails and JSONB separators in the 64 KiB listing.
 const maxBytes=Math.floor((32200-'data:image/webp;base64,'.length)/4)*3
 let low=1,high=95,quality=0,bytes
 while(low<=high){
   const q=(low+high)>>1,encoded=encode(q)
   if(encoded.length<=maxBytes){bytes=encoded;quality=q;low=q+1}
   else high=q-1
 }
 assert.ok(bytes,'Could not fit gallery atlas')
 const preview='data:image/webp;base64,'+bytes.toString('base64')
 const gallery={rails,preview,attract:true}
 const profile={...machine.pinball,...gallery}
 assert.ok(preview.length<=32200&&JSON.stringify(profile).length<=65536)
 // Inside the Tilt source workspace also verify with the shared decoder.
 if(fs.existsSync(__dirname+'/../spec/arcade/src/pinball.ts')){
   const {parsePinball}=await import('../spec/arcade/src/pinball.ts')
   parsePinball(profile)
 }
 const img=await loadImage(bytes)
 assert.equal(img.width,512);assert.equal(img.height,512)
 ctx.drawImage(img,0,0)
 const frames=new Set()
 for(let n=0;n<10;n++){
   const pixels=ctx.getImageData(...cell(n),128,72).data
   frames.add(Buffer.from(pixels).toString('base64'))
 }
 assert.equal(frames.size,10,'Expected ten distinct race frames')
 if(process.env.PREVIEW)fs.writeFileSync('preview.png',atlas.toBuffer('image/png'))
 fs.writeFileSync('gallery.json',JSON.stringify(gallery)+'\n')
 console.log('quality',quality,'webp',bytes.length,'uri',preview.length,'profile',JSON.stringify(profile).length)
}
write().catch(err=>{console.error(err);process.exitCode=1})
