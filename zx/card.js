const card = document.createElement("div");
document.body.appendChild(card);
Vue.createApp(
  {
    props: ["store"],
    computed: {
      m() {
        return this.store.selectedMerchant() || this.store.selectedFacility();
      },
      goods() {
        return this.m
          ? this.store.data.products.filter((p) => p.merchantId === this.m.id)
          : [];
      },
    },
    methods: {
      go() {
        const st = this.store.state;
        if (this.store.navigateTo(st.selectedKind, st.selectedId))
          this.store.playRoute();
      },
    },
    template: `<div id="zx-card"><div class="demo-note">篆新市场 · 模拟导览　仅供演示</div>
<div class="place" v-if="m"><img v-if="m.cover" :src="m.cover"><div style="flex:1;min-width:0"><strong>{{m.name}}　{{m.areaCode}}</strong>
<div v-if="m.cover">{{m.open?'营业中':'休息'}} · {{m.openTime}} 至 {{m.closeTime}}</div>
<div class="goods"><span v-for="p in goods">{{p.productName}} ¥{{p.price}}/{{p.unit}} {{p.soldOut?'售罄':''}}　</span></div>
<div>{{store.state.routeError || (store.state.route ? '路线全长 '+store.state.route.distance+' 米' : '')}}</div></div>
<button @click="go">导航</button><button @click="store.clearSelection()">×</button></div></div>`,
  },
  { store: window.__mallStore },
).mount(card);
