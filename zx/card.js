const card = document.createElement("div");
document.body.appendChild(card);
Vue.createApp(
  {
    props: ["store"],
    data() {
      return {
        query: "",
        sand: false,
        rotating: false,
        labels: false,
        detail: null,
        drawer: false,
        fac: false,
        clock: "",
        timer: null,
        locations: [],
        start: "",
      };
    },
    computed: {
      st() {
        return this.store.state;
      },
      m() {
        return this.store.selectedMerchant() || this.store.selectedFacility();
      },
      goods() {
        return this.store.data.products.filter(
          (p) => p.merchantId === this.m?.id,
        );
      },
      shops() {
        return this.store.data.merchants;
      },
      facilities() {
        return this.store.data.facilities;
      },
      items() {
        const k = this.query.trim().toLowerCase();
        return (this.fac ? this.facilities : this.shops).filter((m) =>
          [
            m.name,
            m.category,
            m.areaCode,
            ...(this.fac
              ? []
              : this.store.data.products
                  .filter((p) => p.merchantId === m.id)
                  .map((p) => p.productName)),
          ]
            .join(" ")
            .toLowerCase()
            .includes(k),
        );
      },
      active() {
        return this.st.route && this.st.routeTargetId === this.m?.id;
      },
      nav() {
        return this.st.nav;
      },
      prog() {
        return Math.round(100 * this.nav.progress) || 0;
      },
    },
    watch: {
      "st.viewMode"(v) {
        if (v !== "3d" && this.sand) this.mode(false);
      },
    },
    mounted() {
      const tick = () =>
        (this.clock = new Date().toLocaleTimeString("zh-CN", {
          hour12: false,
        }));
      tick();
      this.timer = setInterval(tick, 1000);
      this.locations = this.store.data.nodes.map((n) => ({
        ...n,
        name:
          this.shops.find((m) => "shop_" + m.id === n.code)?.name ||
          this.facilities.find((f) => f.nodeCode === n.code)?.name ||
          n.code,
      }));
      this.start = this.st.userPos?.nodeCode;
      const q = new URLSearchParams(location.search);
      if (this.store.runtime.scene && (q.has("sand") || !q.has("id")))
        this.mode(true);
      window.addEventListener("market-pick", this.focus);
      document
        .querySelector(".canvas-wrap")
        ?.addEventListener("pointerdown", this.stop);
      document
        .querySelector(".canvas-wrap")
        ?.addEventListener("wheel", this.stop);
      document.addEventListener("visibilitychange", this.visibility);
    },
    beforeUnmount() {
      clearInterval(this.timer);
    },
    methods: {
      productArt(p) {
        if (p.imageUrl?.startsWith("/uploads/")) return p.imageUrl;
        if (!p.imageUrl?.startsWith("/sample/")) return "";
        const key = {
          鲜花饼: "06",
          野生菌: "01",
          牛肝菌: "01",
          米线: "07",
          饵块: "08",
        }[p.productName];
        return key ? "/zx/produce/" + key + ".png" : "";
      },
      visibility() {
        this.store.runtime.scene?.setAutoRotate(
          !document.hidden && this.rotating,
        );
      },
      stop() {
        this.rotating = false;
        this.visibility();
      },
      rotate() {
        if (this.detail) this.wide();
        this.rotating = !this.rotating;
        this.visibility();
      },
      wide() {
        this.detail = null;
        this.store.runtime.scene?.tourView("wide");
      },
      mode(on) {
        const scene = this.store.runtime.scene;
        if (on && !scene) return;
        this.sand = on;
        document.body.classList.toggle("model", on);
        this.rotating =
          on && !matchMedia("(prefers-reduced-motion: reduce)").matches;
        this.visibility();
        scene?.setLabelMode(on && !this.labels ? "off" : "declutter");
        if (on) this.st.viewMode = "3d";
        this.detail = null;
        this.$nextTick(() =>
          requestAnimationFrame(() => {
            if (on) this.wide();
            else scene?.resetCamera();
          }),
        );
      },
      focus(event) {
        if (!this.sand) return;
        this.stop();
        this.labels = false;
        this.store.runtime.scene.setLabelMode("off");
        const m = this.shops.find((x) => x.id === event.detail.id);
        if (!m) {
          this.detail = null;
          this.mode(false);
          return;
        }
        if (m) {
          this.detail = m;
          this.store.runtime.scene.inspect(m);
        }
      },
      toggleNames() {
        this.labels = !this.labels;
        this.store.runtime.scene.setLabelMode(
          this.labels ? "declutter" : "off",
        );
      },
      begin() {
        this.mode(false);
        this.$nextTick(() => {
          if (!this.active) this.go();
        });
      },
      pick(m) {
        if (this.st.routeTargetId !== m.id) this.store.clearRoute();
        this.store.select({
          kind: this.fac ? "facility" : "merchant",
          id: m.id,
        });
        this.drawer = false;
      },
      locate() {
        const n = this.locations.find((l) => l.code === this.start);
        if (!n) return;
        const resume = this.active;
        this.store.clearRoute();
        this.store.locateAt(n.floorNo, n.x, n.z, "manual");
        this.st.userPos.nodeCode = n.code;
        if (resume) this.go();
      },
      go() {
        if (!this.m) return;
        if (this.active && this.nav.playing) {
          if (this.nav.paused) this.store.resumeRoute();
          else this.store.pauseRoute();
          return;
        }
        if (this.store.navigateTo(this.st.selectedKind, this.st.selectedId))
          this.store.playRoute();
      },
      clear() {
        this.store.clearRoute();
        this.store.clearSelection();
      },
      zoom(f) {
        if (this.sand) {
          this.stop();
          if (f === 1) {
            this.wide();
            return;
          }
        }
        if (this.st.viewMode === "2d")
          document
            .querySelectorAll(".plan-tools button")
            [f === 1 ? 2 : f < 1 ? 0 : 1]?.click();
        else if (f === 1) this.store.runtime.scene?.resetCamera();
        else this.store.runtime.scene?.zoomBy(f);
      },
      tab(v) {
        this.fac = v;
        this.query = "";
      },
    },
    template: `<div id="zx-card">
<header class="hudTop">
<svg viewBox="0 0 1440 76" preserveAspectRatio="none"><defs>
<linearGradient id="titleGlass" x2="0" y2="1"><stop stop-color="#0a204e"/><stop offset=".75" stop-color="#1747a1"/><stop offset="1" stop-color="#317bea"/></linearGradient>
</defs><path d="M0 2 L408 18 L457 61 L982 61 L1032 18 L1440 2 V0 H0Z" fill="url(#titleGlass)" stroke="#498bdf"/>
<path d="M0 48H412L445 72H995L1028 48H1440" stroke="#3268b3" fill="none"/>
<path d="M563 61H877" stroke="#8cf4ff" stroke-width="3"/>
</svg>
<span class="city"><i></i>昆明　/　篆新农贸市场</span>
<h1>篆 新 智 慧 导 览</h1><span class="time">模拟数据　<b>{{clock}}</b></span>
</header>
<div v-if="sand" class="modelTools">
<button @click="rotate">{{rotating?'Ⅱ　暂停环绕':'▷　自动环绕'}}</button>
<button @click="stop();wide()">全景</button>
<button @click="stop();detail=null;store.runtime.scene.tourView('top')">俯视</button>
<button :class="{on:labels}" @click="toggleNames">店名</button>
<button class="primary" @click="mode(false)">导览</button>
</div>
<div v-if="sand" class="modelInfo">
<div v-if="detail"><b>{{detail.name}}</b>　{{detail.areaCode}} <button @click="begin">去这里</button></div>
<span v-else>拖动旋转　·　缩放查看细节　·　点击摊位进入近景</span></div>
<div class="hudMode" v-show="!sand">
<button class="modelBtn" v-if="store.runtime.scene" @click="mode(true)">沙盘</button>
<button class="find" @click="drawer=!drawer" aria-label="查找店铺与设施"><svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="M15 15L22 22"/></svg></button>
<button v-for="v in ['3d','2d','iso']" :key="v" :class="{on:st.viewMode===v}" @click="st.viewMode=v">{{v==='3d'?'三维视图':v==='2d'?'二维平面图':'等距三维'}}</button>
</div>
<div v-if="drawer" class="shade" @click="drawer=false"></div>
<aside class="hudPanel directory" :class="{expanded:drawer}">
<h2><img class="iconBasket" src="/zx/produce/13.png" alt="">市场索引 <button class="dismiss" @click="drawer=false">×</button><small>1F</small></h2>
<div class="tabs"><button :class="{on:!fac}" @click="tab(false)">商户 {{shops.length}}</button><button :class="{on:fac}" @click="tab(true)">设施 {{facilities.length}}</button></div>
<input v-model="query" type="search" :placeholder="fac?'搜索公共设施':'搜索店铺、商品或摊位号'"/>
<div class="places"><button v-for="item in items" :key="item.id" :class="{current:m?.id===item.id}" @click="pick(item)">
<b>{{item.areaCode||'1F'}}</b><span>{{item.name}}<small>{{item.category||'公共设施'}}</small></span><em>›</em></button>
<p v-if="!items.length">没有匹配结果</p></div></aside>
<div class="hudZoom" v-if="st.viewMode!=='iso'"><button @click="zoom(.8)" aria-label="放大">＋</button><button @click="zoom(1)" aria-label="复位">◎</button><button @click="zoom(1.25)" aria-label="缩小">−</button></div>
<aside class="routeSide">
<section class="hudPanel place">
<h2>路线导航 <small>1F</small></h2>
<label>起点<select v-model="start" @change="locate"><option v-for="n in locations" :key="n.code" :value="n.code">{{n.name}}</option></select></label>
<div class="destination"><img class="food" v-if="goods.length&&productArt(goods[0])" :src="productArt(goods[0])" alt=""><div><small>{{m?.areaCode||'目的地'}}　{{m?.category||''}}</small>
<strong>{{m?.name||'请选择目的地'}}</strong></div>
<button v-if="m" @click="clear" aria-label="清除目的地">×</button></div>
<p v-if="m?.category">{{m.open?'营业中':'休息中'}}　{{m.openTime}} – {{m.closeTime}}</p>
<div v-if="active" class="metrics"><div><small>步行距离</small><b>{{st.route.distance}}</b> 米</div><div><small>预计用时</small><b>{{Math.ceil(st.route.distance/1.2)}}</b> 秒</div></div>
<p v-else-if="st.routeError&&m">{{st.routeError}}</p>
<div v-if="active" class="track"><i :style="{width:prog+'%'}"></i></div>
<div class="actions"><button class="primary" @click="m?go():drawer=true">{{!m?'查找目的地':!active?'开始导航':nav.arrived?'重新演示':nav.playing?(nav.paused?'继续演示':'暂停演示'):'播放路线'}}</button>
<button v-if="active" @click="store.clearRoute()">停止</button></div>
</section>
<section class="hudPanel stock"><h2>{{goods.length?'主营商品':'公共设施'}} <small>{{goods.length||facilities.length}}</small></h2>
<div v-if="goods.length" class="list"><div v-for="p in goods"><img class="food" v-if="productArt(p)" :src="productArt(p)" alt=""><span>{{p.productName}}</span><b>{{p.soldOut?'已售罄':'¥'+p.price+' / '+p.unit}}</b></div></div>
<div v-else class="list"><button v-for="f in facilities" @click="tab(true);pick(f)">{{f.name}} <b>›</b></button></div></section>
</aside>
<footer class="hudFoot"><span><i></i>当前位置</span><span><i></i>导航路线</span><span><i></i>目的地</span><small>模拟布局 · 请勿用于现场寻路</small></footer>
</div>`,
  },
  { store: window.__mallStore },
).mount(card);
