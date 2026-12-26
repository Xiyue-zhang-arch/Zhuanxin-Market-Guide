// Orthographic projection. Keep hit regions in the same painter order as the faces.
function draw(ctx, width, height, shops, route, selected, angle, zoom, facilities=[],gpu=false,phase=0,flat=false) {
  const c=Math.cos(angle), s=Math.sin(angle)
  const scale=Math.min(width/118,height/88)*zoom
  function project(x,z,y=0) {
    x-=48; z-=32
    return [width/2+scale*(x*c-z*s),height/2+scale*(3-(flat?1:.68)*(x*s+z*c)-(flat?0:.733*y))]
  }
  function path(points,color,line=0) {
    ctx.beginPath()
    points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y))
    if(line){ctx.strokeStyle=color;ctx.lineWidth=line;ctx.stroke()}
    else {ctx.closePath();ctx.fillStyle=color;ctx.fill()}
  }
  ctx.save()
  ctx.clearRect(0,0,width,height)
  const cx=width/2,cy=height/2
  if(flat){ctx.fillStyle='#071837';ctx.fillRect(0,0,width,height)}
  if(!flat){
    const radius=scale*58
    for(let i=0;i<180;i++){
      const t=i*Math.PI/90
      const point=r=>[cx+Math.cos(t)*r,cy+.72*Math.sin(t)*r]
      path([point(radius),point(radius+(i%6?2:6))],i%6?'#195891':'#539ddf',1)
    }
    for(const r of [radius-3,radius+9]){
      const ring=[]
      for(let i=0;i<=128;i++)ring.push([cx+Math.cos(i*Math.PI/64)*r,cy+.72*Math.sin(i*Math.PI/64)*r])
      path(ring,'rgba(73,165,255,.42)',.7)
    }
    for(let i=0;i<140;i++){
      const x=(i*131.8)%width,y=(i*i*13.7)%height
      if(Math.hypot(x-cx,(y-cy)/.72)<radius)continue
      ctx.fillStyle=i%4?'#236292':'#5db9ec'
      ctx.fillRect(x,y,1.1,1.1)
    }
  }
  const floor=[[0,0],[96,0],[96,64],[0,64],[0,0]].map(([x,z])=>project(x,z))
  if(!gpu||flat)path(floor,'#10365e')
  ctx.shadowColor='#258fff';ctx.shadowBlur=16
  path(floor,'rgba(47,145,255,.46)',5)
  path(floor,'#89eaff',1.25)
  ctx.shadowBlur=0
  const faces=[]
  const depth=m=>m.x*s+m.z*c
  for(const m of [...shops].sort((a,b)=>depth(b)-depth(a))){
    const active=m.id===selected
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[m.x+a*m.w/2,m.z+b*m.d/2])
    const base=corners.map(p=>project(...p)), top=corners.map(p=>project(...p,active?7:4))
    function face(poly,color){if(!gpu||flat)path(poly,color);faces.push({poly,m})}
    base.forEach((p,i)=>{
      const j=(i+1)%4
      if(base[j][0]>p[0]+1e-6)face([p,base[j],top[j],top[i]],active?'#bf5826':i%2?'#0d386d':'#155699')
    })
    face(top,active?'#ffaf43':['#1663a0','#166e83','#444699'][m.id%3])
    if(!gpu||flat){
      path([...top,top[0]],active?'#ffe7a1':'#67daff',1)
      const y=active?7:4
      const side=m.door.z>m.z?1:-1
      for(let j=-2;j<=2;j++){
        const x=m.x+j*m.w*.15
        path([project(x,m.z-m.d*.3,y),project(x,m.z+m.d*.3,y)],'#112e5b',1)
      }
      path([project(m.x-m.w*.44,m.z+side*m.d*.44,y),project(m.x+m.w*.44,m.z+side*m.d*.44,y)],'#96efff',2)
    }
  }
  ctx.fillStyle='#e4faff'
  ctx.font='10px sans-serif';ctx.textAlign='center'
  const end=route[route.length-1]
  const labels=[]
  for(const f of facilities){
    const target=end && Math.hypot(f.x-end.x,f.z-end.z)<.1
    if(!target && f.type!=='entrance' && zoom<1.65)continue
    const [x,y]=project(f.x,f.z)
    const ty=y+(f.z<32?20:-21)
    const w=f.name.length*5+3
    if(labels.some(p=>Math.abs(p.y-ty)<14&&Math.abs(p.x-x)<w+p.w))continue
    labels.push({x,y:ty,w})
    ctx.fillText(f.name,x,ty)
  }
  if(route.length){
    const line=route.map(p=>project(p.x,p.z,.4))
    ctx.lineJoin='round';ctx.lineCap='round'
    ctx.shadowBlur=10;ctx.shadowColor='#11fbe5';path(line,'#06325a',7);path(line,'#36ffe3',4)
    let offset=phase
    for(let i=1;i<line.length;i++){
      const [x,y]=line[i-1], dx=line[i][0]-x,dy=line[i][1]-y,len=Math.hypot(dx,dy)
      if(!len)continue
      for(;offset<len;offset+=22){
        ctx.beginPath();ctx.arc(x+dx*offset/len,y+dy*offset/len,2.2,0,Math.PI*2)
        ctx.fillStyle='#fff';ctx.fill()
      }
      offset-=len
    }
    for(const i of [0,line.length-1]){
      ctx.beginPath();ctx.arc(...line[i],5,0,Math.PI*2)
      ctx.fillStyle=i?'#ffb337':'#ff4866';ctx.fill()
    }
  }
  ctx.shadowBlur=0
  const occupied=[]
  const seen=new Set()
  ctx.textAlign='center'
  ctx.font='bold 10px sans-serif'
  const track=route.map(p=>project(p.x,p.z,.4))
  for(const m of [...shops].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected)||a.id-b.id)){
    const on=m.id===selected
    const [x,y]=project(m.x,m.z,on?7:4)
    const short=m.name.replace(/^(春城|云岭|翠湖|滇南)/,'')
    const text=!on&&zoom<1.3&&!seen.has(short)?short:m.name
    const w=(ctx.measureText(text)?.width||text.length*10)/2+5
    const tx=Math.max(w+3,Math.min(width-w-3,x))
    const ty=y-(flat?0:on?29:12)
    if(x<0||x>width||ty<9||ty>height-10)continue
    if(!on && (labels.some(p=>Math.abs(p.x-tx)<p.w+w&&Math.abs(p.y-ty)<17)||occupied.some(p=>Math.abs(p.x-tx)<p.w+w+4&&Math.abs(p.y-ty)<19)||
       track.some(([u,v])=>Math.abs(u-tx)<w+4&&Math.abs(v-ty)<15)))continue
    seen.add(short)
    occupied.push({x:tx,y:ty,w,m})
    const edge=on?'#ffe081':'#76bdf2'
    if(!flat)path([[x,y],[tx,ty]],edge,.8)
    const rect=[[tx-w,ty-8],[tx+w-3,ty-8],[tx+w,ty-5],[tx+w,ty+8],[tx-w+3,ty+8],[tx-w,ty+5],[tx-w,ty-8]]
    path(rect,on?'#754316':'rgba(7,33,75,.94)')
    path(rect,edge,.8)
    ctx.fillStyle='#f3fbff'
    ctx.fillText(text,tx,ty+3.5)
  }
  ctx.restore()
  faces.reverse()
  return (x,y)=>occupied.find(p=>Math.abs(p.x-x)<p.w&&Math.abs(p.y-y)<9)?.m || faces.find(({poly})=>poly.every(([a,b],i)=>{
    const [u,v]=poly[(i+1)%4]
    return (u-a)*(y-b)-(v-b)*(x-a)<0
  }))?.m
}
module.exports=draw
