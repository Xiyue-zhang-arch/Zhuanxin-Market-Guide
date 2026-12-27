const {
  api,
  photo,
  preview,
  map,
  origin,
  choose,
  scan,
} = require("../utils/api");
Page({
  data: {offline: require("../utils/util").offline},
  onLoad({ id }) {
    this.id = +id;
    this.setData({offline:require("../utils/util").offline})
  },
  async onShow() {
    const id = this.id;
    this.setData({loadError:''})
    try {
    const [m, r] = await Promise.all([
      api("shop/" + id),
      api("catalog?from=" + encodeURIComponent(origin())),
    ]);
    this.setData({
      m: photo(m),
      saved: (wx.getStorageSync("favorites") || []).includes(id),
      nodes: r.nodes,
      position: r.nodes.find((n) => n.code === r.from).name,
      distance: r.shops.find((x) => x.id === id).distance,
    });
    }catch(e){
      this.setData({loadError:e.message||'加载失败'})
    }
  },
  comments(){require('../utils/api').navigate('/pages/comments?id='+this.id+'&name='+encodeURIComponent(this.data.m.name))},
  retry(){return this.onShow()},
  toggleInfo() {
    this.setData({ expanded: !this.data.expanded });
  },
  save() {
    const ids = wx.getStorageSync("favorites") || [];
    wx.setStorageSync(
      "favorites",
      this.data.saved ? ids.filter((i) => i !== this.id) : ids.concat(this.id),
    );
    this.setData({ saved: !this.data.saved });
  },
  async scan() {
    await scan();
    await this.onShow();
  },
  choose,
  preview,
  map,
});
