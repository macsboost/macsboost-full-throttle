// Embedded RGB avoids image IO and asynchronous decoders in the Tilt worker.
function lakePrint(c,bytes){
 const pixels=c.createImageData(500,1000),data=pixels.data
 for(let j=0,k=0;j<data.length;j+=4){
  data[j]=bytes[k++];data[j+1]=bytes[k++];data[j+2]=bytes[k++];data[j+3]=255
 }
 c.putImageData(pixels,0,0)
}
function marineFinish(g,clock){
 const list=g.parts
 const extras=[]
 for(const p of list){
  const {x,y,z,w,d,h,shape,color,angle}=p
  if(shape==='ball'||shape==='model')continue
  if((y===164&&(x===87||x===369)||y===96&&x===228)&&shape==='cylinder'){
   const lit=color==='#bafa12',led=x===228?'#bfff0b':'#02e4fe'
   if(w===46)p.color='#132433'
   if(w===42)p.color='#00aac1'
   if(w===48)p.color='#bfdded'
   if(w===44){p.color=lit?'#faffac':'#102036';p.w=p.d=46}
   if(w===30){p.color=led;p.w=p.d=34}
   if(w===18){p.color=lit?'#ffffff':'#072137';p.w=p.d=23
    extras.push({shape:'ring',x,y,z:z+3,w:19,d:19,h:2,color:lit?'#ffffff':led})
   }
   continue
  }
  if(z===11&&h===20&&color==='#ff243b')p.color='#00798f'
  if(z===22&&h===3&&shape==='box'&&d===16){
   const a=angle||0
   extras.push({shape:'box',x,y,z:24.2,w:w-16,d:10,h:1.5,color:'#0b1930',angle:a},
    {shape:'box',x,y,z:25.3,w:w-19,d:4,h:1.4,color:g.mechanism.tilted?'#ff3521':'#c2ff0e',angle:a})
  }
  if(z===25&&shape==='cylinder'&&w===10){
   p.color='#99b7cc'
   extras.push({shape:'box',x,y,z:27.7,w:7,d:1.6,h:1,color:'#19334d',angle:-.67})
  }
  if(z===11&&h===21&&color==='#bddeea')p.color='#7398b7'
  if(z===11&&h===21&&color==='#ff243b'&&w>100)p.color='#00bcca'
  if(z===27&&w===10&&shape==='cylinder')p.color='#bdedff'
 }
 list.push(...extras.slice(0,Math.max(0,192-list.length)))
}
