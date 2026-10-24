/* V6 · 图表暗色化：ECharts 的轴线 / 图例 / tooltip 原按浅色写死，这里统一改到黑场。
   不改数据，只改外观；对之后 setOption 的调用同样生效。 */
(function () {
  'use strict';
  var MONO = {
    '#23324D': 'rgba(255,255,255,.86)',
    '#5A6B85': 'rgba(255,255,255,.55)',
    '#7A8CA6': 'rgba(255,255,255,.45)',
    '#9AA9BE': 'rgba(255,255,255,.34)',
    '#D9E2EC': 'rgba(255,255,255,.10)',
    '#E4EAF1': 'rgba(255,255,255,.08)',
    '#EEF2F7': 'rgba(255,255,255,.06)',
    '#1F4E79': '#EDEDEF',
    '#3D7FB6': '#A8B4C4'
  };
  var DARK_PALETTE = ['#D5D8DE', '#8FA3BE', '#6F8FAF', '#6FBF8B', '#D6AA69',
                      '#7FA8A2', '#9C86B8', '#C48A72', '#8E9BC4'];

  function isLight(c) {
    if (typeof c !== 'string') return false;
    var s = c.toLowerCase().replace(/\s/g, '');
    return s === '#fff' || s === '#ffffff' || s.indexOf('rgba(255,255,255') === 0 ||
           s.charAt(0) === '#' && parseInt(s.slice(1, 3), 16) > 220;
  }

  function walk(o, key) {
    if (o == null) return o;
    if (typeof o === 'string') {
      var up = o.toUpperCase();
      if (MONO[up]) return MONO[up];
      return o;
    }
    if (Array.isArray(o)) {
      if (key === 'color' && o.length && typeof o[0] === 'string') {
        for (var j = 0; j < o.length; j++) o[j] = DARK_PALETTE[j % DARK_PALETTE.length];
        return o;
      }
      for (var i = 0; i < o.length; i++) o[i] = walk(o[i], key);
      return o;
    }
    if (typeof o === 'object') {
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (typeof v === 'string') {
          if (k === 'backgroundColor' && isLight(v)) { o[k] = 'rgba(15,15,18,.95)'; return; }
          if (k === 'borderColor' && isLight(v)) { o[k] = 'rgba(255,255,255,.12)'; return; }
          o[k] = walk(v, k);
        } else if (v && typeof v === 'object') {
          walk(v, k);
        }
      });
      if (o.extraCssText && typeof o.extraCssText === 'string') {
        o.extraCssText = o.extraCssText.replace(/rgba\(31,78,121,[^)]+\)/g, 'rgba(0,0,0,.55)');
      }
    }
    return o;
  }

  function patchEcharts() {
    var ec = window.echarts;
    if (!ec || ec.__darkPatched) return;
    ec.__darkPatched = true;
    var init = ec.init;
    ec.init = function (el, theme, opt) {
      var chart = init.call(this, el, theme, opt);
      var setOption = chart.setOption.bind(chart);
      chart.setOption = function (option) {
        try { walk(option, ''); } catch (e) { /* 忽略 */ }
        return setOption.apply(null, arguments);
      };
      return chart;
    };
  }

  function retonePalette() {
    var MC = window.MallCharts;
    if (!MC || !MC.PALETTE) return;
    MC.PALETTE.splice.apply(MC.PALETTE, [0, MC.PALETTE.length].concat(DARK_PALETTE));
    MC.PALETTE.__retone = true;   // 挡住 V3 的 iOS 色板回填
  }

  /* 给 body 打上当前视图标记，供 CSS 做「看板不显示导航控件」等差异化处理 */
  (function markView() {
    function mark() {
      var b = document.body;
      if (!b) return;
      var v = document.querySelector('.admin') ? 'admin'
        : (document.querySelector('.dash') ? 'dashboard' : 'guide');
      if (b.getAttribute('data-view') !== v) {
        b.setAttribute('data-view', v);
        b.classList.remove('view-admin', 'view-guide', 'view-dashboard');
        b.classList.add('view-' + v);
      }
    }
    mark();
    setInterval(mark, 400);

    /* 兼容不支持 :has() 的浏览器（如部分华为/旧版 Chromium）：
       给带缩略图的产品行打 has-thumb 标记，布局规则同时提供 class 版本 */
    function tagThumbs() {
      var lis = document.querySelectorAll('.products li');
      for (var i = 0; i < lis.length; i++) {
        var li = lis[i];
        if (li.__thumbTagged) continue;
        li.__thumbTagged = true;
        if (li.querySelector('.p-thumb')) li.classList.add('has-thumb');
      }
    }
    tagThumbs();
    setInterval(tagThumbs, 600);
  })();

  patchEcharts();
  retonePalette();
  var t = setInterval(function () {
    patchEcharts();
    retonePalette();
  }, 200);
  setTimeout(function () { clearInterval(t); }, 20000);
})();

/* =========================================================
 * 原生 <select> → 液态玻璃下拉
 *   原生下拉的弹出列表由浏览器自绘，CSS 完全无法触及（截图里那块白底列表），
 *   所以隐藏原生控件，用自绘按钮 + 玻璃浮层替代；
 *   选择后回写 select.value 并派发 change/input，Vue 的 v-model 照常工作。
 * ========================================================= */
(function (global) {
  'use strict';
  var items = [];        // { sel, btn, sync }
  var current = null;    // 当前打开的菜单

  function closeAll() {
    items.forEach(function (it) { if (it.btn.__menu) it.close(); });
    current = null;
  }

  function link(sel) {
    if (sel.__lgHooked || sel.multiple || sel.size > 1) return;
    sel.__lgHooked = true;

    var wide = /(^|\s)wide(\s|$)/.test(sel.className || '');
    var compact = /mini-select/.test(sel.className || '');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lg-select' + (wide ? ' wide' : '') + (compact ? ' compact' : '');
    btn.innerHTML = '<span class="lg-val"></span><i class="lg-caret"></i>';
    sel.parentNode.insertBefore(btn, sel.nextSibling);
    sel.classList.add('lg-native');

    var val = btn.querySelector('.lg-val');
    function sync() {
      var o = sel.options[sel.selectedIndex];
      val.textContent = o ? o.text : '';
      btn.disabled = !!sel.disabled;
    }
    sync();
    sel.addEventListener('change', sync);
    sel.addEventListener('input', sync);

    function close() {
      if (!btn.__menu) return;
      btn.__menu.remove();
      btn.__menu = null;
      btn.classList.remove('open');
      document.removeEventListener('click', outside, true);
      if (current === it) current = null;
    }
    function outside(e) {
      if (btn.__menu && !btn.__menu.contains(e.target) && e.target !== btn) close();
    }

    function open() {
      if (btn.__menu) return;
      var menu = document.createElement('div');
      menu.className = 'lg-menu';
      [].slice.call(sel.options).forEach(function (o, i) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'lg-item' + (i === sel.selectedIndex ? ' on' : '');
        item.textContent = o.text;
        item.addEventListener('click', function (e) {
          e.stopPropagation();
          if (sel.value !== o.value) {
            sel.value = o.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            sel.dispatchEvent(new Event('input', { bubbles: true }));
          }
          sync();
          close();
        });
        menu.appendChild(item);
      });
      document.body.appendChild(menu);

      var r = btn.getBoundingClientRect();
      var w = Math.max(r.width, 176);
      menu.style.minWidth = w + 'px';
      menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
      var h = menu.offsetHeight;
      var top = r.bottom + 6;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
      menu.style.top = top + 'px';

      btn.__menu = menu;
      btn.classList.add('open');
      current = it;
      document.addEventListener('click', outside, true);
    }

    var it = { sel: sel, btn: btn, sync: sync, close: close };
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (btn.__menu) { close(); return; }
      closeAll();
      open();
    });
    items.push(it);
  }

  function scan() {
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      if (!document.contains(it.sel)) {
        if (it.btn.parentNode) it.btn.parentNode.removeChild(it.btn);
        items.splice(i, 1);
      } else {
        it.sync();          // Vue 改动选中值（非用户操作）时同步文字
      }
    }
    var list = document.querySelectorAll('select');
    for (var j = 0; j < list.length; j++) link(list[j]);
  }

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAll(); });
  window.addEventListener('resize', closeAll);
  window.addEventListener('scroll', closeAll, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
  else scan();
  setInterval(scan, 700);
})(window);
