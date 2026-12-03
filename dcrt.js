/* Minimal runtime for the exported Design Component page (Preact based).
   Supports {{ holes }}, <sc-if>, <sc-for>, event/ref attributes and the DCLogic class API. */
(function () {
  'use strict';
  var P = window.preact, h = P.h, render = P.render, Component = P.Component;

  function DCLogic() { this.props = {}; this.state = {}; }
  DCLogic.prototype.setState = function (u, cb) {
    var cur = this.state || {};
    var patch = typeof u === 'function' ? u(cur, this.props) : u;
    if (!this._pendingPrev) this._pendingPrev = cur;
    this.state = Object.assign({}, cur, patch || {});
    if (this._host) this._host.forceUpdate(cb);
  };
  DCLogic.prototype.forceUpdate = function (cb) { if (this._host) this._host.forceUpdate(cb); };
  window.DCLogic = DCLogic;

  var WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  var BOOL = { controls: 1, muted: 1, autoplay: 1, loop: 1, disabled: 1, hidden: 1, checked: 1, playsinline: 1, open: 1, selected: 1 };

  function lookup(scope, path) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return +path;
    var m = /^(['"])(.*)\1$/.exec(path);
    if (m) return m[2];
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function str(v) { return v == null || v === false ? '' : String(v); }
  function compileValue(raw) {
    var m = WHOLE.exec(raw);
    if (m) { var p = m[1]; return function (s) { return lookup(s, p); }; }
    if (raw.indexOf('{{') < 0) return function () { return raw; };
    var pieces = [], last = 0, mm; HOLE.lastIndex = 0;
    while ((mm = HOLE.exec(raw))) { pieces.push(raw.slice(last, mm.index)); pieces.push({ p: mm[1] }); last = HOLE.lastIndex; }
    pieces.push(raw.slice(last));
    return function (s) { var o = ''; for (var i = 0; i < pieces.length; i++) { var x = pieces[i]; o += typeof x === 'string' ? x : str(lookup(s, x.p)); } return o; };
  }

  function compileChildren(node) {
    var out = [];
    for (var c = node.firstChild; c; c = c.nextSibling) { var f = compile(c); if (f) out.push(f); }
    return function (s) { var r = []; for (var i = 0; i < out.length; i++) { var v = out[i](s); if (v != null) r.push(v); } return r; };
  }

  function compile(node) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      if (t.indexOf('{{') < 0) return function () { return t; };
      var fv = compileValue(t), whole = WHOLE.test(t);
      return function (s) { var v = fv(s); return whole ? str(v) : v; };
    }
    if (node.nodeType !== 1) return null;
    var tag = node.localName;
    if (tag === 'helmet' || tag === 'script') return null;
    if (tag === 'sc-if') {
      var cond = compileValue(node.getAttribute('value') || '');
      var kids = compileChildren(node.content || node);
      return function (s) { return cond(s) ? kids(s) : null; };
    }
    if (tag === 'sc-for') {
      var list = compileValue(node.getAttribute('list') || '');
      var as = node.getAttribute('as') || 'item';
      var body = compileChildren(node);
      return function (s) {
        var arr = list(s) || [], r = [];
        for (var i = 0; i < arr.length; i++) { var sc = Object.create(s); sc[as] = arr[i]; sc.$index = i; r.push(body(sc)); }
        return r;
      };
    }
    var attrs = [];
    for (var i = 0; i < node.attributes.length; i++) {
      var a = node.attributes[i], name = a.name;
      if (name.indexOf('hint-') === 0) continue;
      var val = a.value;
      if (val === '' && BOOL[name.toLowerCase()]) { attrs.push([name, function () { return true; }]); continue; }
      attrs.push([name, compileValue(val)]);
    }
    var children = compileChildren(tag === 'template' ? node.content : node);
    return function (s) {
      var props = {};
      for (var i = 0; i < attrs.length; i++) {
        var n = attrs[i][0], v = attrs[i][1](s);
        if (n.slice(0, 2) === 'on' && typeof v !== 'function') continue;
        if (n === 'ref' && typeof v !== 'function') continue;
        if (v === undefined || v === null) continue;
        props[n] = v;
      }
      return h.apply(null, [tag, props].concat(children(s)));
    };
  }

  function boot() {
    var tpl = document.getElementById('dc-tpl');
    var src = document.getElementById('dc-logic').textContent;
    var Comp = new Function('DCLogic', src + '\n;return Component;')(DCLogic);
    var root = compileChildren(tpl.content);
    var inst;
    function Host() {
      Component.call(this);
      inst = new Comp();
      inst.props = inst.props || {};
      inst.state = inst.state || {};
      inst._host = this;
    }
    Host.prototype = Object.create(Component.prototype);
    Host.prototype.constructor = Host;
    Host.prototype.componentDidMount = function () { inst._pendingPrev = null; if (inst.componentDidMount) inst.componentDidMount(); };
    Host.prototype.componentDidUpdate = function () {
      var prev = inst._pendingPrev || inst.state; inst._pendingPrev = null;
      if (inst.componentDidUpdate) inst.componentDidUpdate(inst.props, prev);
    };
    Host.prototype.componentWillUnmount = function () { if (inst.componentWillUnmount) inst.componentWillUnmount(); };
    Host.prototype.render = function () {
      var vals = inst.renderVals ? inst.renderVals() : {};
      var r = root(vals);
      return r.length === 1 ? r[0] : h(P.Fragment, null, r);
    };
    render(h(Host), document.getElementById('app'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
