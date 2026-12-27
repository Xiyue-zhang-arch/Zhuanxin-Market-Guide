const tools = document.createElement("div");
document.body.appendChild(tools);
Vue.createApp({
  data: () => ({
    visible: false,
    show: false,
    panel:false,feedback:[],mode:'pending',cursor:0,nextPage:false,photo:'',busy:false,
    invite:'',inviteStatus:'',inviteTimer:0,requestId:0,
    claims: [],
    facilities: [],
    nodes: [],
    categories: [],
    stats: [],
    category: "",
    form: { type: "amenity" },
    error: "",
  }),
  mounted() {
    setInterval(() => {
      this.visible = window.MallUI.Auth.state.role === "admin";
      if(!this.visible&&this.show)this.closePanel()
    }, 700);
  },
  methods: {
    async requestFeedback(path,body) {
      const response=await fetch('/api/market/comments/'+path,{
        method:body?'POST':'GET',
        headers:{authorization:'Bearer '+MallUI.Auth.getToken(),'content-type':'application/json'},
        body:body?JSON.stringify(body):undefined
      })
      if(!response.ok)throw Error((await response.json()).error||'操作未完成')
      return response.json()
    },
    clearPhotos(){
      for(const row of this.feedback)for(const src of row.previews)URL.revokeObjectURL(src)
      this.feedback=[]
      this.photo=''
    },
    closePanel(){
      this.requestId++
      this.clearPhotos()
      this.show=false
      this.panel=false
      this.invite=''
      this.error=''
      clearTimeout(this.inviteTimer)
    },
    async showFeedback(mode='pending',cursor=0) {
      const seq=++this.requestId
      this.error=''
      this.panel=true
      this.mode=mode
      this.busy=true
      this.clearPhotos()
      try {
        const res=await this.requestFeedback('queue?mode='+mode+(cursor?'&before='+cursor:''))
        if(seq!==this.requestId)return
        this.cursor=cursor
        this.nextPage=res.more
        this.feedback=res.items.map(r=>({...r,note:'',previews:[]}))
        await Promise.all(this.feedback.map(async row=>{
          for(const path of row.images){
            const img=await fetch(path,{headers:{authorization:'Bearer '+MallUI.Auth.getToken()}})
            if(!img.ok)throw Error('图片加载失败，请刷新')
            const blob=await img.blob()
            if(seq!==this.requestId)return
            row.previews.push(URL.createObjectURL(blob))
          }
        }))
      }catch(e){if(seq===this.requestId)this.error=e.message}
      finally{if(seq===this.requestId)this.busy=false}
    },
    async decide(row,action){
      if(this.busy)return
      if(['hide','reject'].includes(action)&&!row.note.trim()){
        this.error='请先填写处理原因'
        return
      }
      this.busy=true
      const seq=this.requestId
      try{
        await this.requestFeedback(row.id+'/moderate',{action,reason:row.note})
        if(seq===this.requestId)await this.showFeedback(this.mode,this.cursor)
      }catch(e){this.error=e.message}
      finally{if(seq===this.requestId)this.busy=false}
    },
    async phoneInvite(revoke){
      this.error=''
      this.invite=''
      try{
        const grant=await this.requestFeedback('invite',{revoke})
        clearTimeout(this.inviteTimer)
        this.invite=grant.image||''
        this.inviteTimer=setTimeout(()=>{this.invite=''},120000)
        this.inviteStatus=revoke?'已撤销手机试评权限':'在手机评价页扫码，2 分钟内有效，仅可使用一次。'
      }catch(e){this.error=e.message}
    },
    async call(path, body) {
      this.error = "";
      const response = await fetch("/api/market/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: "Bearer " + MallUI.Auth.getToken(),
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) {
        this.error = data.error;
        return;
      }
      if (!body) {
        Object.assign(this, data);
        this.show = true;
        return;
      }
      this.form = { type: "amenity" };
      this.category = "";
      await this.call("review");
    },
    review(a, status) {
      this.call("review", { ...a, status });
    },
    download() {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(this.stats, null, 2)], {
          type: "application/json",
        }),
      );
      link.download = "模拟区访问统计.json";
      link.click();
      URL.revokeObjectURL(link.href);
    },
  },
  template: `<div v-if="visible" id="ops-market">
<button @click="call('review')">摊位审核与设施</button>
<section v-if="show">
<button style="float:right" @click="closePanel">关闭</button>
<h2><img src="/zx/produce/14.png" width="66" alt="">篆新市场 · 模拟区管理</h2>
<div class="feedback-tabs">
<button @click="panel=false;requestId++;clearPhotos();error=''">摊位与设施</button>
<button @click="showFeedback()">顾客评价</button>
</div>
<p role="alert" class="feedback-error" v-if="error">{{error}}</p>
<div v-if="panel" class="feedback-panel">
  <div class="feedback-tools">
    <button :class="{current:mode===key}" v-for="(label,key) in {pending:'待审核',reports:'举报处理',published:'已公开'}" :key="key" @click="showFeedback(key)">{{label}}</button>
    <button @click="showFeedback(mode)">刷新</button>
  </div>
  <details>
    <summary>手机试评授权</summary>
    <p>仅在可信私人热点使用。试评权限持续 30 分钟，仅限测试内容，不要上传个人资料。</p>
    <button @click="phoneInvite(false)">生成一次性试评码</button>
    <button @click="phoneInvite(true)">撤销全部试评权限</button>
    <p>{{inviteStatus}}</p><img v-if="invite" :src="invite" width="200" alt="临时试评码">
  </details>
  <p v-if="busy">加载中…</p>
  <p v-else-if="!feedback.length&&!error">当前没有记录</p>
  <article v-for="row in feedback" :key="row.id">
    <strong>{{row.name}} · {{row.parent?'商家回复':'顾客评价'}} {{row.score?'★ '+row.score:''}}</strong>
    <p>#{{row.id}}　{{new Date(row.created).toLocaleString()}}</p>
    <p v-if="row.parent">原评价 · {{row.original}}</p>
    <p class="feedback-body">{{row.body}}</p>
    <img v-for="src in row.previews" :key="src" :src="src" @click="photo=src" class="review-thumb" alt="评价配图">
    <p v-for="r in row.reports" :key="r.reason" class="flag">{{r.reason}} · {{r.count}} 人举报</p>
    <div class="feedback-tools">
      <input v-model="row.note" maxlength="80" placeholder="驳回或下架时填写原因">
      <button v-if="row.state==='pending'" :disabled="busy||row.images.length!==row.previews.length" @click="decide(row,'approve')">通过</button>
      <button v-else-if="row.reports.length" :disabled="busy" @click="decide(row,'keep')">维持展示</button>
      <button class="negative" :disabled="busy" @click="decide(row,row.state==='pending'?'reject':'hide')">{{row.state==='pending'?'驳回':'下架'}}</button>
    </div>
  </article>
  <button v-if="cursor" @click="showFeedback(mode)">回到首页</button>
  <button v-if="nextPage&&feedback.length" @click="showFeedback(mode,feedback[feedback.length-1].id)">下一页</button>
  <div v-if="photo" class="feedback-photo" @click="photo=''"><img :src="photo" alt="点击关闭大图"></div>
</div>
<template v-else>
<h3>认领审核</h3><p v-if="!claims.length">还没有申请</p>
<p v-for="a in claims" :key="a.user_id">{{a.username}} · {{a.name}} · {{a.contact}} · {{a.status}}
<button v-if="a.status!=='approved'" @click="review(a,'approved')">批准</button>
<button v-if="a.status!=='rejected'" @click="review(a,'rejected')">{{a.status==='approved'?'撤销':'驳回'}}</button></p>
<h3>商品分类</h3><p>{{categories.join('、')}}</p>
<input v-model="category" placeholder="新分类名称"><button @click="call('category',{name:category})">新增分类</button>
<h3>设施与节点</h3>
<select @change="form=Object.assign({},facilities[$event.target.value]||{type:'amenity'})"><option value="">新建设施</option><option v-for="(f,i) in facilities" :value="i">{{f.name}}</option></select>
<input v-model="form.name" placeholder="设施名称">
<select v-model="form.type"><option value="wc">卫生间</option><option value="entrance">出入口</option><option value="amenity">其他设施</option></select>
<select v-model="form.nodeCode"><option v-for="n in nodes" :value="n.code">{{n.code}} ({{n.x}}, {{n.z}})</option></select>
<button @click="call('facility',form)">保存设施</button>
<div v-if="form.nodeCode"><p>模拟位置码 · ZX:{{form.nodeCode}}</p><img width="148" :src="'/api/market/code.png?node='+form.nodeCode"></div><h3>模拟区请求次数</h3><button @click="download">导出 JSON</button>
<p v-for="e in stats">{{e.kind}} · {{e.subject}}　{{e.n}} 次</p>
</template></section></div>`,
}).mount(tools);
