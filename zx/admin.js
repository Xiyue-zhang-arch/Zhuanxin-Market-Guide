const tools = document.createElement("div");
document.body.appendChild(tools);
Vue.createApp({
  data: () => ({
    visible: false,
    show: false,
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
    }, 700);
  },
  methods: {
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
<button style="float:right" @click="show=false">关闭</button>
<h2><img src="/zx/produce/14.png" width="66" alt="">篆新市场 · 模拟区管理</h2><p style="color:#ac3a22">{{error}}</p>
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
</section></div>`,
}).mount(tools);
