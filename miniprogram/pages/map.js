const { offline, art } = require("../utils/util");
const { api } = require("../utils/api");
function steps(points) {
  const list = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      x = b.x - a.x,
      z = b.z - a.z;
    if (!x && !z) continue;
    const direction =
      (z > 0 ? "北" : z < 0 ? "南" : "") + (x > 0 ? "东" : x < 0 ? "西" : "");
    const last = list[list.length - 1];
    if (last && last.direction === direction) last.distance += Math.hypot(x, z);
    else list.push({ direction, distance: Math.hypot(x, z) });
  }
  return list.map((s) => ({
    ...s,
    distance: Math.round(s.distance * 10) / 10,
  }));
}
Page({
  data: { offline, art, error: "", steps: [] },
  async onLoad(q) {
    q={...q,from:q.from||'entrance_1_7000'}
    this.query = q;
    this.setData({offline:require("../utils/util").offline})
    this.angle=.41; this.zoom=1; this.routePoints=[]
    try {
      const r=await api('catalog?from='+encodeURIComponent(q.from||'entrance_1_7000'))
      this.originName=r.nodes.find(n=>n.code===r.from)?.name||r.from
      this.shops=r.shops
      this.facilities=r.facilities
      this.setData({stalls:r.shops.map(m=>m.id),selected:q.kind==='facility'?null:r.shops.find(m=>m.id===Number(q.id))||r.shops[0]})
      this.paint()
      if(q.plan!=='1') return
      const facility = q.kind === "facility";
      const target = (facility ? r.facilities : r.shops).find(
        (m) => m.id === Number(q.id),
      );
      if (!target || target.distance === null) throw Error("没有可通行路线");
      const end = facility ? target.nodeCode : target.node;
      const start = r.nodes.find((n) => n.code === q.from);
      this.setData({ name: target.name, start: start.name });
      if (end === q.from) return this.setData({ error: "已在目的地附近" });
      const route = await api(
        "plan?from=" +
          encodeURIComponent(q.from) +
          "&to=" +
          encodeURIComponent(end),
      );
      if(this.seq)return
      this.routePoints=route.segments.flatMap(s=>s.points)
      this.paint()
      this.setData({
        distance: route.distance,seconds:Math.ceil(route.distance/1.2),
        steps: steps(route.segments[0].points),
      });
    } catch (e) {
      if(this.seq)return
      this.setData({ error: e.message });
    }
  },
  onReady(){
    wx.createSelectorQuery().in(this).select('#scene').fields({node:true,size:true,rect:true}).exec(([box])=>{
      if(!box?.node||!box.width||!box.height)return this.setData({mapError:'画布初始化失败，请重新进入地图'})
      const ratio=Math.min(3,(wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio||1)
      this.box=box
      box.node.width=box.width*ratio
      box.node.height=box.height*ratio
      this.ctx=box.node.getContext('2d')
      if(!this.ctx)return this.setData({mapError:'微信画布上下文不可用'})
      this.ctx.scale(ratio,ratio)
      wx.createSelectorQuery().in(this).select('#model').fields({node:true}).exec(([model])=>{
        if(!model?.node || this.gone)return
        try{
          model.node.width=box.width*ratio
          model.node.height=box.height*ratio
          this.renderer=require('../utils/scene')(model.node)
          this.setData({gpu:true})
        }catch(e){console.warn('Canvas fallback',e.message)}
        this.paint()
      })
      this.paint()
    })
  },
  resetView(){this.angle=this.data.flat?0:.41;this.zoom=1;this.paint()},
  mode(e){this.setData({flat:e.currentTarget.dataset.mode==='2d'});this.resetView()},
  scaleView(e){this.zoom=Math.max(.7,Math.min(2.5,this.zoom*Number(e.currentTarget.dataset.scale)));this.paint()},
  planSelected(){if(this.data.selected)return this.navigate(this.data.selected)},
  toggleMotion(){
    if(this.timer)return this.stopMotion()
    this.setData({motion:true})
    this.timer=setInterval(()=>{this.phase=((this.phase||0)+1.5)%22;this.paint()},50)
  },
  stopMotion(){clearInterval(this.timer);this.timer=null;if(this.data.motion)this.setData({motion:false})},
  onHide(){this.stopMotion()},
  onShow(){this.paint()},
  onUnload(){this.gone=true;this.stopMotion();this.renderer?.dispose();this.ctx=null},
  paint(){
    if(!this.ctx||!this.shops)return
    try{if(!this.data.flat)this.renderer?.draw(this.box.width,this.box.height,this.shops,this.data.selected?.id,this.angle,this.zoom)}
    catch(e){this.renderer=null;this.setData({gpu:false})}
    try {this.hit=require('../utils/sandbox')(this.ctx,this.box.width,this.box.height,this.shops,this.routePoints,
      this.data.selected?.id,this.angle,this.zoom,this.facilities,!!this.renderer,this.phase||0,this.data.flat)}catch(e){this.setData({mapError:"沙盘绘制失败 · "+e.message})}
  },
  onPageScroll(e){this.scrollTop=e.scrollTop},
  point(t){
    if(!t)return null
    const box=this.box||{}
    return {
      x:t.x??((t.pageX??t.clientX)-(box.left||0)),
      y:t.y??((t.pageY??(t.clientY+(this.scrollTop||0)))-(box.top||0))
    }
  },
  begin(e){
    const a=this.point(e.touches[0]),b=this.point(e.touches[1])
    this.drag={x:a.x,y:a.y,angle:this.angle,zoom:this.zoom,gap:b?Math.hypot(a.x-b.x,a.y-b.y):0}
  },
  move(e){
    const a=this.point(e.touches[0]),b=this.point(e.touches[1]),d=this.drag
    if(!d||!!b!==!!d.gap)return this.begin(e)
    if(b)this.zoom=Math.max(.7,Math.min(2.5,d.zoom*Math.hypot(a.x-b.x,a.y-b.y)/d.gap))
    else if(!this.data.flat)this.angle=d.angle+(a.x-d.x)*.012
    this.paint()
  },
  end(e){
    const d=this.drag,a=this.point(e.changedTouches[0])
    this.drag=null
    if(!d||d.gap||!a||Math.hypot(a.x-d.x,a.y-d.y)>6)return
    const selected=this.hit?.(a.x,a.y)
    if(selected){
      this.setData({selected})
      this.paint()
      this.navigate(selected)
    }
  },
  async navigate(shop){
    this.stopMotion()
    const seq=this.seq=(this.seq||0)+1
    const from=this.query.from||'entrance_1_7000'
    this.routePoints=[]
    this.setData({name:shop.name,start:this.originName,distance:null,steps:[],error:''})
    this.paint()
    try{
      if(shop.distance===null) throw Error('没有可通行路线')
      if(shop.node===from) throw Error('已在目的地附近')
      const route=await api('plan?from='+encodeURIComponent(from)+'&to='+encodeURIComponent(shop.node))
      if(seq!==this.seq)return
      this.routePoints=route.segments.flatMap(s=>s.points)
      this.setData({distance:route.distance,seconds:Math.ceil(route.distance/1.2),steps:steps(this.routePoints)})
      this.paint()
    }catch(e){if(seq===this.seq)this.setData({error:e.message})}
  },
  select(e) {
    this.setData({selected:this.shops.find(m=>m.id===Number(e.currentTarget.dataset.id))});
  },
  detail() {
    wx.navigateTo({url:"/pages/shop?id="+this.data.selected.id});
  },
});
