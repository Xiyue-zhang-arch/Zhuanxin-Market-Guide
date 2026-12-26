// Shared world coordinates with sandbox.js. One batched mesh per selection.
module.exports=function createScene(canvas){
 const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true})
 if(!gl)throw Error('WebGL unavailable')
 const program=gl.createProgram()
 function shader(type,src){
   const obj=gl.createShader(type)
   gl.shaderSource(obj,src)
   gl.compileShader(obj)
   if(!gl.getShaderParameter(obj,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(obj))
   gl.attachShader(program,obj)
   gl.deleteShader(obj)
 }
 shader(gl.VERTEX_SHADER,`attribute vec3 position, tint;
 uniform vec4 camera;
 varying lowp vec3 color;
 void main(){
   vec3 p=position-vec3(48.,0.,32.);
   float u=p.x*camera.x-p.z*camera.y;
   float v=p.x*camera.y+p.z*camera.x;
   gl_Position=vec4(u*camera.z,(.68*v+.733*p.y-3.)*camera.w,(.733*v-.68*p.y)/100.,1.);
   color=tint;
 }`)
 shader(gl.FRAGMENT_SHADER,`precision mediump float;
 varying lowp vec3 color;
 void main(){gl_FragColor=vec4(color,1.);}`)
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 gl.enable(gl.DEPTH_TEST)
 gl.clearColor(0,0,0,0)
 const buffer=gl.createBuffer()
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
 for(const [name,offset] of [['position',0],['tint',12]]){
   const id=gl.getAttribLocation(program,name)
   gl.enableVertexAttribArray(id)
   gl.vertexAttribPointer(id,3,gl.FLOAT,false,24,offset)
 }
 const camera=gl.getUniformLocation(program,'camera')
 let last,active,count
 function build(shops,selected){
   const mesh=[]
   function block(x,z,w,d,y,h,top,side){
     const corners=[[-1,-1],[1,-1],[1,1],[-1,1]]
     const ring=t=>corners.map(([i,j])=>[x+i*w/2,t,z+j*d/2])
     const bottom=ring(y),roof=ring(y+h)
     const face=(a,b,c,d,col)=>{for(const p of [a,b,c,a,c,d])mesh.push(...p,...col)}
     face(...roof,top)
     for(let i=0;i<4;i++){
       const j=(i+1)%4
       face(bottom[i],bottom[j],roof[j],roof[i],side.map(k=>k*(i%2?.69:1)))
     }
   }
   const navy=[.025,.095,.26],ice=[.48,.92,1],sky=[.1,.55,.98]
   block(48,32,96,64,-3,2.8,[.07,.2,.41],navy)
   block(48,32,96.3,64.3,-2.3,.36,sky,sky)
   block(48,32,96,64,-.2,.2,[.07,.21,.43],ice)
   for(let x=0;x<=96;x+=3)block(x,32,.085,64,0,.04,[.14,.35,.64],navy)
   for(let z=0;z<=64;z+=3)block(48,z,96,.085,0,.04,[.14,.35,.64],navy)
   for(let i=1;i<96;i+=2)for(const z of [0,64])block(i,z,.24,.18,-2.1,1.9,sky,sky)
   for(let i=1;i<64;i+=2)for(const x of [0,96])block(x,i,.18,.24,-2.1,1.9,sky,sky)
   for(const x of [24,72])for(const z of [2,62]){
     for(const a of [-4,4])block(x+a,z,.58,.7,0,4,ice,sky)
     block(x,z,9,.92,4,1,ice,ice)
   }
   for(const x of [51,62,76,87])for(const z of [27,36]){
     block(x,z,3.3,3.3,0,.56,ice,sky)
     block(x,z,.6,.6,.56,1.4,sky,navy)
     block(x,z,2.6,2.6,1.96,1.7,[.08,.69,.65],[.04,.4,.46])
     block(x,z,1.8,1.8,3.66,.67,[.28,.9,.71],[.12,.52,.47])
   }
   const palette=[[.14,.45,.88],[.04,.68,.71],[.3,.36,.87],[.12,.56,.96],[.46,.32,.85],[.07,.54,.78]]
   for(const m of shops){
     const on=m.id===selected,h=on?7:4
     const tone=on?[1,.5,.12]:palette[m.id%6],rim=on?[1,.88,.46]:ice
     const side=m.door.z>m.z?1:-1
     function part(x,z,w,d,y,b,t,s=t){block(m.x+x*m.w/8,m.z+side*z*m.d/12,w*m.w/8,d*m.d/12,y,b,t,s)}
     part(0,0,8,12,.05,.38,tone,sky)
     part(0,-1.3,7.6,9,.43,h-1,navy,tone.map(v=>v*.51))
     for(const x of [-3.7,3.7])for(const z of [-5.5,5.5])part(x,z,.34,.34,.43,h-.43,rim,sky)
     part(0,4.7,6.7,1.65,.43,1.16,rim,tone)
     for(let j=-2;j<=2;j++)part(j*1.28,4.7,.95,1,1.59,.42,j%2?ice:tone)
     part(0,-.8,8,10,h-.6,.54,tone,navy)
     for(const x of [-3.85,3.85])part(x,-.8,.24,10,h-.06,.17,rim)
     for(const z of [-5.7,4.1])part(0,z,8,.22,h-.06,.16,rim)
     for(let j=-3;j<=3;j++)part(j,5,1,1.7,h-.85,.48,j%2?tone:rim)
     for(let j=-2;j<=2;j++)part(j*1.18,-1,.8,6.8,h-.05,.13,tone.map(v=>v*.68),navy)
   }
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh),gl.STATIC_DRAW)
   count=mesh.length/6
   last=shops;active=selected
 }
 return {
   draw(w,h,shops,selected,angle,zoom){
     if(gl.isContextLost())throw Error('context lost')
     if(shops!==last||selected!==active)build(shops,selected)
     const scale=Math.min(w/118,h/88)*zoom
     gl.viewport(0,0,canvas.width,canvas.height)
     gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
     gl.uniform4f(camera,Math.cos(angle),Math.sin(angle),2*scale/w,2*scale/h)
     gl.drawArrays(gl.TRIANGLES,0,count)
   },
   dispose(){gl.deleteBuffer(buffer);gl.deleteProgram(program)}
 }
}
