const {
  api,
  navigate,
  photo,
  preview,
  map,
  origin,
  choose,
  scan,
} = require("../utils/api");
Page({
  data: {
    connection:'连接中',
    endpoint:require('../utils/util').API_BASE,
    lan: require('../utils/util').API_BASE===require('../utils/lan'),
    art: require("../utils/util").art,
    offline: require("../utils/util").offline,
    filters: ["全部"],
    filterIndex: 0,
    q: "",
    category: "",
    mode: "逛摊位",
    modes: ["逛摊位", "公共设施", "我的收藏", "店内实景"],
    shops: [],
    nodes: [],
  },
  facilityFilter(e){
    this.setData({facilityType:e.currentTarget.dataset.type})
    return this.refresh()
  },
  onShow() {
    return this.refresh();
  },
  async refresh(submit = false) {
    const seq = (this.seq = (this.seq || 0) + 1);
    const { q, category, mode } = this.data;
    if(this.data.lan)this.setData({connection:"连接中",requestError:""})
    try {
    const r = await api(
      "catalog?from=" +
        encodeURIComponent(origin()) +
        "&q=" +
        encodeURIComponent(q) +
        "&category=" +
        encodeURIComponent(category) +
        "&submit=" +
        (submit ? 1 : 0) +
        "&facility=" +
        (mode === "公共设施" ? 1 : 0) + "&facilityType=" + (this.data.facilityType || ""),
    );
    if (seq !== this.seq) return;
    const fav = wx.getStorageSync("favorites") || [];
    const shops = r.shops
      .filter((m) =>
        mode === "我的收藏"
          ? fav.includes(m.id)
          : mode === "店内实景"
            ? m.inside
            : true,
      )
      .map(photo)
      .map((m) => {
        const exact = m.products.filter((p) => p.productName.includes(q));
        return {
          ...m,
          showcase: category
            ? m.products
            : q && exact.length
              ? exact
              : m.products.slice(0, 1),
        };
      });
    this.setData({
      ...r,
      connection:"已连接",requestError:"",
      filters: ["全部", ...r.categories],
      shops,
      facilities: r.facilities.filter((f) => (!this.data.facilityType || f.type===this.data.facilityType) && f.name.includes(q)),
      position: r.nodes.find((n) => n.code === r.from).name,
    });
    } catch(e) {
      if(seq!==this.seq)return
      const error=e.message||'请求失败'
      this.setData({connection:'加载失败',requestError:error,shops:[],facilities:[]})
      if(this.data.lan&&!this.data.offline)this.diagnose(error,seq)
    }
  },
  switchMode(){
    if(!this.data.lan)return
    const u=require('../utils/util')
    u.offline=!u.offline
    this.setData({offline:u.offline,requestError:'',shops:[],facilities:[],q:'',category:'',filterIndex:0,facilityType:''})
    return this.refresh()
  },
  diagnose(error,seq){
    const update=network=>{
      if(seq!==this.seq || this.data.offline)return
      this.setData({network,advice:require('../utils/connection')(error,network)})
    }
    update('未知')
    if(wx.getNetworkType)wx.getNetworkType({success:r=>update(r.networkType)})
  },
  copyEndpoint(){wx.setClipboardData({data:this.data.endpoint+'/api/market/catalog'})},
  retry(){return this.refresh()},
  search(e) {
    this.setData({ q: e.detail.value || "" });
    clearTimeout(this.timer);
    if (e.type === "submit") return this.refresh(true);
    else this.timer = setTimeout(() => this.refresh(), 250);
  },
  tab(e) {
    this.setData({
      mode: e.currentTarget.dataset.mode,
      filterIndex: 0,
      q: "",
      category: "",
    });
    return this.refresh();
  },
  filter(e) {
    const i = Number(e.detail.value);
    this.setData({ filterIndex: i, category: i ? this.data.filters[i] : "" });
    return this.refresh();
  },
  detail(e) {
    navigate("/pages/shop?id=" + e.currentTarget.dataset.id);
  },
  merchant() {
    navigate("/pages/merchant");
  },
  async scan() {
    await scan();
    await this.refresh();
  },
  choose,
  map,
  preview,
});
