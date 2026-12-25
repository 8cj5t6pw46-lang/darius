
(function () {
'use strict';
var root, tplEl, comp, pending = false;
function schedule() { if (pending) return; pending = true; Promise.resolve().then(function () { pending = false; render(); }); }
class DCLogic {
  constructor(props) { this.props = props || {}; this.state = {}; }
  setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state, this.props) : p); schedule(); }
  forceUpdate() { schedule(); }
}
class Component extends DCLogic {
  constructor(props) {
    super(props);
    var mapOk = false;
    try { mapOk = localStorage.getItem('ccd-map') === '1'; } catch (e) {}
    this.state = { lang: null, legal: null, pos: [50, 50, 50, 50], drag: -1, booking: false, bk: {}, bkErr: false, bkSent: false, mapOn: mapOk, lb: -1 };
  }
  componentDidMount() { this.lockScroll(); this.setupWash(); }
  componentDidUpdate() { this.lockScroll(); this.setupWash(); }
  // ---------- WASH: a 3D X6 drops in dirty. Swipe turns it, the sponge cleans it. ----------
  setupWash() {
    var self = this, host = document.querySelector('[data-wash]');
    if (!host) return;
    if (this._wash && this._wash.el === host && host.firstChild) { this._wash.labels(); return; }
    var FILES = { mesh: '/img/x6.bin', mud: '/img/x6-mud.webp', still: '/img/x6v4-still.webp?v=6', floor: '/img/x6v4-floor.webp', sponge: '/img/sponge.webp',
      move: '/img/x6v4-move.webp', sheets: ['/img/x6v4-0.webp?v=7', '/img/x6v4-1.webp?v=7', '/img/x6v4-2.webp?v=7', '/img/x6v4-3.webp?v=7', '/img/x6v4-4.webp?v=7', '/img/x6v4-5.webp?v=7'] };
    // where each picture sits: car x, y, then x, y, width, height in its sheet
    var RECT = [1027,519,1478,465,508,418,1069,519,1472,466,511,423,1073,519,1506,911,546,425,1065,519,1432,916,588,429,1045,519,0,913,640,432,1019,519,0,908,691,435,993,519,737,465,737,437,967,519,0,466,778,436,941,518,864,466,813,435,917,518,839,466,841,433,893,518,644,913,866,429,870,518,695,908,890,424,849,518,0,1339,909,418,830,518,928,1345,927,411,811,518,945,1349,945,404,795,518,0,1756,957,396,781,518,0,1761,969,388,771,518,0,1769,975,379,764,518,980,1761,977,370,761,518,0,1768,972,379,755,518,0,1761,967,389,753,518,0,1353,956,399,751,518,0,1349,944,408,751,517,0,1347,926,418,753,516,905,907,906,427,754,516,0,906,884,435,758,516,0,466,860,441,762,517,0,466,835,446,768,517,1197,0,808,450,779,517,1216,0,775,452,797,516,525,0,737,454,820,516,525,0,691,458,849,516,555,0,643,460,884,516,0,0,591,462,923,516,0,0,555,463,965,516,0,0,525,463,1012,516,0,0,521,461,1059,516,0,0,521,462,1069,516,0,0,551,462,1074,516,595,0,582,462,1051,516,559,0,634,461,1027,516,529,0,683,459,1001,516,1266,0,728,454,975,517,1220,0,767,452,950,518,1202,0,801,450,925,517,1181,0,829,447,901,516,0,467,855,442,876,516,778,467,881,436,854,516,0,907,901,428,832,517,0,1345,924,419,813,519,0,1349,941,408,795,519,960,1353,955,399,780,519,973,1761,968,388,769,519,979,1769,972,377,762,518,0,1761,976,371,757,518,976,1768,975,379,755,518,971,1761,967,387,754,518,961,1756,956,396,752,518,948,1349,943,404,751,518,930,1347,927,411,752,518,913,1339,908,418,754,518,888,906,886,424,756,518,638,911,864,429,759,518,0,916,839,433,767,518,859,467,810,435,781,518,0,467,774,437,801,518,0,465,733,438,826,519,782,466,686,436,858,518,0,911,634,434,896,518,843,916,585,431,936,519,1514,913,542,425,980,519,1589,908,511,423], SIZE = [[2000,2136],[2040,2156],[2000,2151],[2060,2153],[2060,2154],[2120,2152]];
    // camera of the 72 pictures, in picture pixels. VW x VH is the part of the picture the stage shows
    var E = .1585088, D = 3.341573, F = 1231, CX = 1304.5, CY = 696, GZ = -.497, VX = 704.5, VY = 440, VW = 1200, VH = 640, N = 72, TAU = Math.PI * 2, STEP = TAU / N;
    var CE = Math.cos(E), SE = Math.sin(E), POSE = 30 * STEP;
    var calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    function mk(tag, cls, parent) { var n = document.createElement(tag); if (cls) n.className = cls; if (parent) parent.appendChild(n); return n; }
    host.textContent = '';
    var el = mk('div', 'w-root', host); // state classes live inside, so a page update never resets them
    var stage = mk('div', 'w-stage', el), floor = mk('div', 'w-floor', stage), shade = mk('canvas', 'w-shade', stage), car = mk('div', 'w-car', stage);
    shade.width = 300; shade.height = 160;
    var view = mk('canvas', 'w-view', car); view.setAttribute('role', 'img');
    var lampL = mk('span', 'w-lamp', car), lampR = mk('span', 'w-lamp', car);
    var fx = mk('canvas', 'w-fx', stage); fx.width = 750; fx.height = 400;
    var sponge = mk('div', 'w-sponge', stage);
    var bar = mk('div', 'w-bar', el), txt = mk('p', 'w-txt', bar), meter = mk('div', 'w-meter', bar), fill = mk('i', '', meter), row = mk('div', 'w-row', bar);
    txt.setAttribute('role', 'status'); meter.setAttribute('aria-hidden', 'true');
    var btn = mk('button', 'ccd-btn w-btn', row); btn.type = 'button';
    stage.tabIndex = 0; stage.setAttribute('role', 'group');
    var fc = fx.getContext('2d'), sc = shade.getContext('2d');
    var gl = null, G = null, imgs = [], mudImg = null, moveImg = null, mesh = null;
    var psi = POSE, spin = 0, goal = null, mode = 'wait', auto = null, dots = [], raf = 0, last = 0, press = 0, shown = -1, visible = true, idle = 0, dropT = -1, dropAt = 0, wipe = 0, gloss = calm ? 1 : 0;
    var home = { x: .13, y: .9 }, pos = { x: home.x, y: home.y }, target = { x: home.x, y: home.y }, tilt = 0, vel = 0;
    var dirt = null, count = null, total = 1, got = 0, dirtMoved = false;

    function pixels() { return Math.min(window.devicePixelRatio || 1, 3, 1440 / (stage.clientWidth || 1)) * fine; } // full sharpness on phones, never more than the pictures hold
    var said = '';
    function labels() {
      var t = self._t || {}, p = mode === 'done' ? 100 : Math.min(99, Math.round(got / total * 100 / .9)), now = (mode === 'done') + '|' + t.washAlt;
      if (now !== said) {
        said = now; view.setAttribute('aria-label', t.washAlt || ''); stage.setAttribute('aria-label', t.washTurn || '');
        txt.textContent = mode === 'done' ? t.washDone : t.washHint; btn.textContent = mode === 'done' ? t.washAgain : t.washAuto;
      }
      if (p !== shown) { shown = p; fill.style.transform = 'scaleX(' + p / 100 + ')'; }
    }
    // object point -> picture pixel
    function proj(x, y, z, c, s) { var X = x * c + y * s, Y = y * c - x * s, dep = D - (Y * CE + z * SE); return [CX + F * X / dep, CY - F * (z * CE - Y * SE) / dep, dep]; }

    var VS = 'attribute vec3 p;attribute vec3 n;attribute vec3 g;attribute float w;uniform vec2 r;uniform vec2 ra;uniform vec2 rb;uniform float fl;varying vec2 ua;varying vec2 ub;varying vec3 P;varying vec3 Q;varying float W;varying float sy;varying vec3 S;varying vec3 Z;' +
      'const float CE=' + CE.toFixed(7) + ';const float SE=' + SE.toFixed(7) + ';' +
      'vec3 pr(vec3 p,vec2 r){float X=p.x*r.x+p.y*r.y,Y=p.y*r.x-p.x*r.y;float d=' + D.toFixed(6) + '-(Y*CE+p.z*SE);return vec3(' + CX.toFixed(1) + '+1231.*X/d,696.-1231.*(p.z*CE-Y*SE)/d,d);}' +
      'void main(){vec3 s=pr(vec3(p.xy,mix(p.z,' + (2 * GZ).toFixed(4) + '-p.z,fl)),r);ua=pr(p,ra).xy;ub=pr(p,rb).xy;P=p;Q=n;W=w;S=vec3(g.x*r.x+g.y*r.y,g.y*r.x-g.x*r.y,g.z);Z=vec3(p.x*r.x+p.y*r.y,p.y*r.x-p.x*r.y,p.z);sy=1080.-s.y;gl_Position=vec4((s.x-' + VX.toFixed(1) + ')/600.-1.,1.-(s.y-440.)/320.,(s.z-3.3)/2.5,1.);}';
    var FS = 'precision highp float;uniform sampler2D A;uniform sampler2D B;uniform sampler2D M;uniform sampler2D V;uniform vec4 oa;uniform vec4 ob;uniform vec4 da;uniform vec4 db;uniform vec3 mv;uniform float mixv;uniform float lit;uniform float gh;uniform vec2 rr;varying vec2 ua;varying vec2 ub;varying vec3 P;varying vec3 Q;varying float W;varying float sy;varying vec3 S;varying vec3 Z;' +
      // o: car x, y and place in the sheet, d: size and 1 / sheet size
      'vec4 pic(sampler2D t,vec2 u,vec4 o,vec4 d){vec2 q=(u-o.xy)*.9;if(q.x<1.||q.y<1.||q.x>d.x-1.||q.y>d.y-1.)return vec4(0.);return texture2D(t,(o.zw+q)*d.zw);}' +
      'vec3 mud(vec3 p,vec3 n){vec3 w=abs(n)+.001;w*=w;w/=w.x+w.y+w.z;return texture2D(M,p.yz).rgb*w.x+texture2D(M,p.xz+.37).rgb*w.y+texture2D(M,p.xy+.71).rgb*w.z;}' +
      // the studio mirrored in paint and glass: two long softboxes above, a light wall behind the camera, a dark floor
      'float sb(float x,float a,float b,float e){return smoothstep(a-e,a+e,x)*(1.-smoothstep(b-e,b+e,x));}' +
      'float studio(vec3 d,float e){float u=max(d.z,.02);vec2 q=d.xy/u;float s=(sb(q.x,-1.9,-.75,e)+sb(q.x,.75,1.9,e))*sb(q.y,-3.2,3.2,e*3.)*smoothstep(.05,.3,d.z);' +
      'float w=sb(d.z,.10,.27,e*.22)*.75*(.45+.55*smoothstep(-.4,.9,d.y));return s+w+.10*smoothstep(-.05,.9,d.z)+.30*sb(d.z,-.55,-.12,.12);}' +
      'void main(){if(gh>0.&&P.z>-.02)discard;vec4 c;' +
      'if(gh>0.){c=vec4(0.);float s=2.+46.*clamp(P.z+.5,0.,.5);for(int i=0;i<5;i++){vec2 o=vec2(.35,1.)*(float(i)-2.)*s*.9;c+=mix(pic(A,ua+o,oa,da),pic(B,ub+o,ob,db),mixv);}c*=.2;}' +
      // move both neighbour pictures towards each other, so nothing doubles or pulses in between
      'else{vec2 m=clamp((ua-vec2(744.,508.))/8.,vec2(.5),vec2(139.5,65.5));m=(texture2D(V,(mv.xy+m)/vec2(1680.,396.)).rg*255.-128.)*.1*mv.z;vec2 pa=ua-m*mixv,pb=ub+m*(1.-mixv);c=mix(pic(A,pa,oa,da),pic(B,pb,ob,db),mixv);' +
      // blending softens a little: sharpen just enough to keep every angle equally crisp
      'if(c.a>.86){vec2 e=vec2(1.1,0.);vec4 g=mix(pic(A,pa+e.xy,oa,da)+pic(A,pa-e.xy,oa,da)+pic(A,pa+e.yx,oa,da)+pic(A,pa-e.yx,oa,da),pic(B,pb+e.xy,ob,db)+pic(B,pb-e.xy,ob,db)+pic(B,pb+e.yx,ob,db)+pic(B,pb-e.yx,ob,db),mixv)*.25;if(g.a>.86)c.rgb=clamp(c.rgb+(c.rgb-g.rgb)*(.12+1.15*mixv*(1.-mixv)),0.,1.);}}' +
      'if(c.a<.02)discard;' +
      'vec3 raw=c.rgb/c.a;float R0=dot(raw,vec3(.3,.5,.2));vec3 N=normalize(S),V=normalize(vec3(0.,'+(D*CE).toFixed(5)+','+(D*SE).toFixed(5)+')-Z),RF=reflect(-V,N);float fr=pow(1.-clamp(dot(N,V),0.,1.),4.);' +
      // the windows are marked in the pictures: alpha .88 instead of 1
      'float glass=smoothstep(.80,.87,c.a)*(1.-smoothstep(.90,.985,c.a));c.a=min(1.,c.a/.88);' +
      'float whl=max(1.-smoothstep(.20,.225,length(vec2(P.y-.82,P.z+.31))),1.-smoothstep(.20,.225,length(vec2(P.y+.83,P.z+.31))))*smoothstep(.3,.36,abs(P.x));' +
      'float red=smoothstep(.12,.3,raw.r-raw.g);' +
      'float paint=(1.-glass)*(1.-whl)*(1.-red)*smoothstep(.07,.15,R0);' +
      // the pictures already hold the real metallic paint: lift them a little, keep the darks deep
      'vec3 col=raw*(.92+.85*raw)*1.12;col=mix(col,raw*vec3(1.55,1.,1.),red);col=mix(col,min(raw*1.55,1.),whl);' +
      'float st=studio(RF,.10);' +
      'col+=paint*st*(.035+.42*fr)*vec3(.80,.93,1.10);' +
      // windows: sky fading down the glass and a soft diagonal light that slides along as the car turns
      'float dg=Z.x*.8+Z.z*1.1+rr.y*.35;float sk=.055*smoothstep(.02,.42,P.z)+.075*sb(dg,-.10,.16,.07)+.04*sb(dg,.24,.31,.03);' +
      'col=mix(col,vec3(.010,.013,.018)+vec3(.20,.225,.25)*R0*(1.-.35*R0)+(sk*.6+studio(RF,.3)*(.05+.35*fr))*vec3(.84,.95,1.10),glass);' +
      'col*=mix(.35,1.,smoothstep(.0,.95,c.a));float L=max(dot(col,vec3(.3,.5,.2)),R0*R0*.9);' +
      'if(W>.004){vec3 n=normalize(Q);vec3 m=mud(P*.93,n),k=mud(P*2.9+.2,n);float h=clamp((P.z+.5)/.95,0.,1.);' +
      'float arch=max(1.-abs(length(vec2(P.y-.82,(P.z+.31)))-.30)*4.,1.-abs(length(vec2(P.y+.83,(P.z+.31)))-.30)*4.);' +
      'float f=.60-.62*h+(m.r-.5)*1.15+(k.r-.5)*.55+.26*clamp(arch,0.,1.)+.10*step(.0,P.y)*P.y;' +
      'float film=smoothstep(.10,1.05,f)*.74+.15;vec3 k2=mud(P*2.1+.55,n);float dots=max(smoothstep(.4,.75,k.g),smoothstep(.45,.8,k2.g)*.85)*smoothstep(1.05,.1,h+(.5-m.r)*.9);' +
      'float edge=smoothstep(.0,.8,W*1.25-(1.-m.r)*.5*(1.-W)-.05);float al=clamp(film+dots*.42*(1.-film),0.,.9)*edge;' +
      'vec3 e=mix(vec3(.55,.47,.37),vec3(.33,.255,.175),clamp(dots*.75+(k.b-.5)*.9+(m.r-.45)*.8,0.,1.));e*=.30+1.05*sqrt(L)+.12*n.z;' +
      'col=mix(col,e,al);}' +
      'if(gh>0.){float k=gh*c.a*smoothstep(-.02,-.5,P.z)*smoothstep(-.55,-.1,normalize(Q).z)*smoothstep(0.,90.,sy);gl_FragColor=vec4(min(col,1.)*k,k*.35);}else gl_FragColor=vec4(min(col,1.)*c.a,c.a);}';
    function initGL() {
      gl = view.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: true, powerPreference: 'default' });
      if (!gl) return false;
      function sh(t, src) { var s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; }
      var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
      ['p', 'n', 'w', 'g'].forEach(function (a, i) { gl.bindAttribLocation(pr, i, a); }); gl.linkProgram(pr); gl.useProgram(pr);
      G = { u: {}, tex: [], ib: gl.createBuffer(), vb: gl.createBuffer(), nb: gl.createBuffer(), wb: gl.createBuffer() };
      ['r', 'ra', 'rb', 'A', 'B', 'M', 'V', 'oa', 'ob', 'da', 'db', 'mv', 'mixv', 'lit', 'fl', 'gh', 'rr'].forEach(function (k) { G.u[k] = gl.getUniformLocation(pr, k); });
      gl.uniform1i(G.u.A, 0); gl.uniform1i(G.u.B, 1); gl.uniform1i(G.u.M, 2); gl.uniform1i(G.u.V, 4);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.frontFace(gl.CW); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.vb); gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.nb); gl.bufferData(gl.ARRAY_BUFFER, mesh.n, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.wb); gl.bufferData(gl.ARRAY_BUFFER, dirt, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, mesh.s, gl.STATIC_DRAW); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.f, gl.STATIC_DRAW);
      G.mud = tex(mudImg, true); G.move = moveImg ? tex(moveImg, false) : null; imgs.forEach(function (im, i) { if (im) G.tex[i] = tex(im, false); });
      return true;
    }
    function tex(im, tile) {
      var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !tile); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      var w = tile ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (tile) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, tile ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      return t;
    }
    // picture k sits in sheet [0,2,4,1,3,5][k%6]
    var SHEET = [0, 2, 4, 1, 3, 5];
    function have(k) { return !!G.tex[SHEET[((k % N) + N) % 6]]; }
    function render() {
      if (!gl || !G || gl.isContextLost()) return;
      var w = Math.round(stage.clientWidth * pixels()), h = Math.round(w * VH / VW);
      if (w && view.width !== w) { view.width = w; view.height = h; gl.viewport(0, 0, w, h); }
      var f = psi / STEP, a = Math.floor(f), b = a + 1, i;
      for (i = 0; i < 6 && !have(a); i++) a--;
      for (i = 0; i < 6 && !have(b); i++) b++;
      var m = (f - a) / (b - a);
      function place(k, o, d) { k = ((k % N) + N) % N; var q = k * 6, z = SIZE[SHEET[k % 6]]; gl.uniform4f(o, RECT[q], RECT[q + 1], RECT[q + 2], RECT[q + 3]); gl.uniform4f(d, RECT[q + 4], RECT[q + 5], 1 / z[0], 1 / z[1]); return k; }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.tex[SHEET[((a % N) + N) % 6]]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tex[SHEET[((b % N) + N) % 6]]);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.mud); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, G.move);
      gl.uniform2f(G.u.r, Math.cos(psi), Math.sin(psi)); gl.uniform2f(G.u.rr, Math.cos(psi), Math.sin(psi)); gl.uniform2f(G.u.ra, Math.cos(a * STEP), Math.sin(a * STEP)); gl.uniform2f(G.u.rb, Math.cos(b * STEP), Math.sin(b * STEP));
      var ka = place(a, G.u.oa, G.u.da); place(b, G.u.ob, G.u.db); gl.uniform3f(G.u.mv, (ka % 12) * 140, Math.floor(ka / 12) * 66, b - a === 1 && G.move ? 1 : 0); gl.uniform1f(G.u.mixv, m); gl.uniform1f(G.u.lit, wipe);
      if (dirtMoved) { gl.bindBuffer(gl.ARRAY_BUFFER, G.wb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dirt); dirtMoved = false; }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (gloss > 0) { // the car mirrored in the damp floor, under the car itself
        gl.uniform1f(G.u.fl, 1); gl.uniform1f(G.u.gh, gloss * .5); gl.frontFace(gl.CCW); gl.drawElements(gl.TRIANGLES, mesh.f.length, gl.UNSIGNED_SHORT, 0); gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      gl.uniform1f(G.u.fl, 0); gl.uniform1f(G.u.gh, 0); gl.frontFace(gl.CW); gl.drawElements(gl.TRIANGLES, mesh.f.length, gl.UNSIGNED_SHORT, 0);
      var c = Math.cos(psi), s = Math.sin(psi), facing = c * -1; // headlights look towards -y
      [[lampL, .378], [lampR, -.378]].forEach(function (q) {
        var p = proj(q[1], -1.18, .004, c, s); q[0].style.left = ((p[0] - VX) / VW * 100).toFixed(2) + '%'; q[0].style.top = ((p[1] - VY) / VH * 100).toFixed(2) + '%';
        q[0].style.setProperty('--f', Math.max(0, Math.min(1, (facing + q[1] / .378 * s * -.55) * 1.7)).toFixed(2));
      });
      shadow(c, s);
    }
    function shadow(c, s) {
      sc.clearRect(0, 0, 300, 160); sc.fillStyle = 'rgba(0,0,0,.2)';
      function pt(x, y) { var p = proj(x, y, GZ, c, s); return [(p[0] - VX) / 4, (p[1] - VY) / 4]; }
      for (var i = 0; i < 14; i++) {
        var g = -.24 + i * .032, hw = .54 + g, hl = 1.27 + g * 1.15, r = .16 + Math.max(0, g) * 1.2, k, q; sc.beginPath();
        for (k = 0; k < 28; k++) { var an = k / 28 * TAU, cx = Math.cos(an), cy = Math.sin(an); q = pt(Math.sign(cx) * (hw - r) + cx * r, Math.sign(cy) * (hl - r) + cy * r); if (k) sc.lineTo(q[0], q[1]); else sc.moveTo(q[0], q[1]); }
        sc.fill();
      }
      sc.fillStyle = 'rgba(0,0,0,.42)';
      [[.46, .81], [-.46, .81], [.46, -.82], [-.46, -.82]].forEach(function (w) {
        for (var j = 0; j < 3; j++) { sc.beginPath(); for (var k = 0; k < 14; k++) { var an = k / 14 * TAU, q = pt(w[0] + Math.cos(an) * (.065 + j * .02), w[1] + Math.sin(an) * (.05 + j * .045)); if (k) sc.lineTo(q[0], q[1]); else sc.moveTo(q[0], q[1]); } sc.fill(); }
      });
    }
    function reset() {
      for (var i = 0; i < dirt.length; i++) { dirt[i] = 1; } got = 0; shown = -1; dirtMoved = true; wipe = 0; spin = 0; idle = 0;
      el.classList.remove('is-done'); mode = 'play'; labels(); wake();
    }
    // sponge at stage point u,v (0..1): clean every surface point under it that faces the viewer
    function scrub(x0, y0, x1, y1, dt, R) {
      var c = Math.cos(psi), s = Math.sin(psi), px = VX + x1 * VW, py = VY + y1 * VH, qx = VX + x0 * VW, qy = VY + y0 * VH, ex = px - qx, ey = py - qy, len = ex * ex + ey * ey, v = mesh.v, n = mesh.n, hitAny = false;
      var power = Math.min(1, .045 * Math.sqrt(len) / 6 + dt * 2.6);
      for (var i = 0, j = 0; i < dirt.length; i++, j += 3) {
        if (dirt[i] <= 0) continue;
        var X = v[j] * c + v[j + 1] * s, Y = v[j + 1] * c - v[j] * s, z = v[j + 2], dep = D - (Y * CE + z * SE);
        var ny = n[j + 1] * c - n[j] * s; if (ny * CE + n[j + 2] * SE < -.12) continue;
        var sx = CX + F * X / dep, sy = CY - F * (z * CE - Y * SE) / dep, t = len > 1 ? Math.max(0, Math.min(1, ((sx - qx) * ex + (sy - qy) * ey) / len)) : 1;
        var ax = sx - qx - ex * t, ay = sy - qy - ey * t, d = Math.sqrt(ax * ax + ay * ay) / R; if (d >= 1) continue;
        var o = dirt[i]; dirt[i] = Math.max(0, o - power * 2.4 * (1 - d * d)); hitAny = true;
        if (count[i] && o > .3 && dirt[i] <= .3) got++;
      }
      if (hitAny) {
        dirtMoved = true; var dist = Math.sqrt(len);
        if (dist > 2) for (var m = 0; m < Math.min(4, dist / 10) && dots.length < 110; m++) dots.push({ x: x1 * 750 + (Math.random() - .5) * R * .9, y: y1 * 400 + (Math.random() - .5) * R * .7, r: 2 + Math.random() * Math.random() * 9, a: 1, s: 6 + Math.random() * 22, foam: true });
        labels(); if (!auto && got / total >= .9) finish();
      }
    }
    function finish() { if (mode === 'done') return; mode = 'done'; press = 0; auto = null; goal = null; idle = 0; el.classList.add('is-done'); target.x = home.x; target.y = home.y; labels(); wake(); }
    function puff() {
      for (var i = 0; i < 46; i++) { var side = i % 2 ? 1 : -1; dots.push({ x: 750 * (.5 + side * (.10 + Math.random() * .30)), y: 400 * (.84 + Math.random() * .08), vx: side * (40 + Math.random() * 130), r: 8 + Math.random() * 20, a: .34, s: -(6 + Math.random() * 20), foam: false }); }
      wake();
    }
    function drawFx(dt) {
      fc.clearRect(0, 0, 750, 400);
      for (var i = dots.length - 1; i >= 0; i--) {
        var o = dots[i]; o.a -= dt * (o.foam ? .95 : .42); if (o.a <= 0) { dots.splice(i, 1); continue; }
        o.y += o.s * dt; if (o.vx) { o.x += o.vx * dt; o.vx *= .96; o.r += 22 * dt; }
        fc.beginPath(); fc.arc(o.x, o.y, Math.max(0, o.r), 0, TAU);
        if (o.foam) { fc.fillStyle = 'rgba(255,255,255,' + (o.a * .5).toFixed(3) + ')'; fc.fill(); fc.strokeStyle = 'rgba(255,255,255,' + (o.a * .75).toFixed(3) + ')'; fc.lineWidth = 1; fc.stroke(); }
        else { fc.fillStyle = 'rgba(118,104,88,' + (o.a * .30).toFixed(3) + ')'; fc.fill(); }
      }
    }
    function settle() { if (mode !== 'done' || calm) goal = Math.round(psi / STEP) * STEP; } // rest on a full-sharpness view
    var fxOn = false, turning = null;
    // a phone that cannot keep up gets a slightly smaller picture instead of a stutter
    // (30 pictures a second is normal in low power mode, so only slower than that counts)
    var fine = 1, slow = 0, seen = 0;
    function pace(ms) {
      if (ms > 200 || mode === 'wait') { seen = slow = 0; return; }
      seen++; if (ms > 42) slow++;
      if (seen >= 40) { if (slow > 24 && fine > .7) fine -= .15; seen = slow = 0; }
    }
    function frame(now) {
      raf = 0; pace(now - last); var dt = Math.max(.001, Math.min(.08, (now - last) / 1000 || .016)), before = psi, k; last = now;
      if (dropT >= 0) { dropT = Math.max(0, Math.min(1, (now - dropAt) / 1150)); k = 1 - Math.pow(1 - Math.min(1, dropT / .62), 1.6); psi = POSE - (1 - k) * 1.5; if (dropT >= 1) { dropT = -1; psi = POSE; } }
      if (dropT < 0 && gloss < 1 && mode === 'play') { gloss = Math.min(1, gloss + dt * 2.5); dirtMoved = true; }
      if (auto) {
        auto.t += dt / 7.5; psi += dt / 7.5 * TAU * 1.04; press = 1;
        target.x = .5 + .20 * Math.sin(auto.t * TAU * 3.5); target.y = .47 + .25 * Math.sin(auto.t * TAU * 8);
        if (auto.t >= 1) finish();
      }
      if (goal !== null) { var g = goal - psi; psi += g * (1 - Math.pow(.004, dt)); if (Math.abs(g) < .003) { psi = goal; goal = null; } }
      else if (!turning && spin) { psi += spin * dt; spin *= Math.pow(.06, dt); if (Math.abs(spin) < .12) { spin = 0; settle(); } }
      if (mode === 'done') {
        if (wipe < 1 || dirtLeft) { for (var i = 0; i < dirt.length; i++) if (dirt[i] > 0) dirt[i] = Math.max(0, dirt[i] - dt * 2.2); dirtMoved = true; dirtLeft = wipe < .9; }
        wipe = Math.min(1, wipe + dt * 1.6);
        if (!turning && !spin && goal === null && !calm && idle >= 0) { idle += dt; psi += Math.min(1, Math.max(0, idle - .9)) * .34 * dt; }
      }
      var ease = 1 - Math.pow(auto ? .0000001 : .0000001, dt), ox = pos.x, oy = pos.y;
      pos.x += (target.x - pos.x) * ease; pos.y += (target.y - pos.y) * ease;
      vel += ((pos.x - ox) / dt - vel) * .25; tilt += (Math.max(-1, Math.min(1, vel * .9)) - tilt) * .3;
      if (press && !turning && mode === 'play') scrub(ox, oy, pos.x, pos.y, dt * (Math.abs(pos.x - ox) + Math.abs(pos.y - oy) > .0004 || auto ? 1 : 0), auto ? 210 : host.clientWidth < 700 ? 124 : 106);
      sponge.style.transform = 'translate3d(' + (pos.x * stage.clientWidth).toFixed(1) + 'px,' + (pos.y * stage.clientHeight).toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + (press ? .94 : 1) + ')';
      sponge.style.backgroundPosition = (Math.round((tilt + 1) * 3) / 6 * 100).toFixed(2) + '% 0';
      if (dots.length || fxOn) { drawFx(dt); fxOn = dots.length > 0; }
      if (psi !== before || dirtMoved || view.width !== Math.round(stage.clientWidth * pixels()) || mode === 'done' && wipe < 1) render();
      if (visible && (auto || gloss < 1 && mode !== 'wait' || dropT >= 0 || goal !== null || spin || turning || dots.length || press || mode === 'done' && !calm && idle >= 0 || mode === 'done' && wipe < 1 || Math.abs(target.x - pos.x) + Math.abs(target.y - pos.y) > .0006 || Math.abs(tilt) > .02)) wake();
    }
    var dirtLeft = true;
    function wake() { if (!raf) { if (performance.now() - last > 100) last = performance.now() - 16; raf = requestAnimationFrame(frame); } }
    function aim(e, lift) {
      var r = stage.getBoundingClientRect(); if (!r.width) return;
      target.x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); target.y = Math.max(0, Math.min(1, (e.clientY - lift - r.top) / r.height)); wake();
    }
    // swipe or drag sideways turns the car (up and down still scrolls the page)
    stage.addEventListener('pointerdown', function (e) {
      if (mode === 'wait' || e.button > 0 || (e.pointerType !== 'mouse' && e.target === sponge)) return;
      if (auto) stopAuto();
      turning = { id: e.pointerId, x: e.clientX, t: performance.now(), v: 0 }; spin = 0; goal = null; idle = 0; press = 0;
      try { stage.setPointerCapture(e.pointerId); } catch (x) {} el.classList.add('is-turn'); wake();
    });
    stage.addEventListener('pointermove', function (e) {
      if (turning && e.pointerId === turning.id) {
        var now = performance.now(), dx = (e.clientX - turning.x) / (stage.clientWidth || 1) * 3.6, h = Math.max(4, now - turning.t) / 1000;
        psi += dx; turning.v = turning.v * .6 + dx / h * .4; turning.x = e.clientX; turning.t = now; dirtMoved = true; wake(); return;
      }
      if (e.pointerType !== 'mouse' || mode !== 'play') return;
      if (auto) return; press = 1; aim(e, 0);
    });
    function release(e) {
      if (!turning || e.pointerId !== turning.id) return;
      spin = performance.now() - turning.t < 90 && !calm ? Math.max(-7, Math.min(7, turning.v)) : 0; turning = null; el.classList.remove('is-turn'); if (Math.abs(spin) < .12) { spin = 0; settle(); } wake();
    }
    stage.addEventListener('pointerup', release); stage.addEventListener('pointercancel', release);
    stage.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'mouse' || auto || turning) return; press = 0; target.x = home.x; target.y = home.y; wake(); });
    // touch: drag the sponge
    var held = null;
    sponge.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' || mode !== 'play') return; e.preventDefault(); if (auto) stopAuto(); held = e.pointerId; spin = 0; press = 1; try { sponge.setPointerCapture(e.pointerId); } catch (x) {} aim(e, 26); });
    sponge.addEventListener('pointermove', function (e) { if (e.pointerId !== held || mode !== 'play') return; aim(e, 26); });
    function up(e) { if (e.pointerId !== held) return; held = null; if (auto) return; press = 0; target.x = pos.x; target.y = pos.y; wake(); }
    sponge.addEventListener('pointerup', up); sponge.addEventListener('pointercancel', up);
    function stopAuto() { auto = null; press = 0; labels(); }
    function turn(dir) { return function () { if (mode === 'wait') return; if (auto) stopAuto(); idle = -1; spin = 0; goal = Math.round(((goal === null ? psi : goal) + dir * Math.PI / 4) / STEP) * STEP; if (calm) { psi = goal; goal = null; dirtMoved = true; } wake(); }; }
    stage.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); turn(e.key === 'ArrowLeft' ? -1 : 1)(); } });
    btn.addEventListener('click', function () {
      if (mode === 'wait') return;
      if (mode === 'done') { reset(); return; }
      if (calm) { finish(); return; }
      if (!auto) { auto = { t: 0 }; goal = null; spin = 0; wake(); }
    });
    window.addEventListener('resize', function () { dirtMoved = true; wake(); });
    if (window.IntersectionObserver) new IntersectionObserver(function (en) { visible = en[en.length - 1].isIntersecting; if (visible) wake(); }).observe(stage);
    view.addEventListener('webglcontextlost', function (e) { e.preventDefault(); G = null; });
    view.addEventListener('webglcontextrestored', function () { try { initGL(); dirtMoved = true; view.width = 1; wake(); } catch (x) { plain(); } });

    this._wash = { el: host, labels: labels }; labels();
    function plain() { // no WebGL or a file missing: just show the car
      if (el.classList.contains('is-plain')) return;
      mode = 'wait'; var im = mk('img', 'w-still', car); im.src = FILES.still; im.alt = (self._t || {}).washAlt || ''; el.classList.add('is-plain', 'is-in');
    }
    function load(src) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { if (i.decode) i.decode().then(function () { ok(i); }, function () { ok(i); }); else ok(i); }; i.onerror = no; i.src = src; }); }
    function parse(buf) {
      var h = new Uint16Array(buf, 0, 2), nv = h[0], nf = h[1], q = new Uint16Array(buf, 4, nv * 3), f = new Uint16Array(buf, 4 + nv * 6, nf * 3), v = new Float32Array(nv * 3), n = new Float32Array(nv * 3), i, j;
      for (i = 0; i < v.length; i++) v[i] = (q[i] / 65535 * 2 - 1) * 1.7;
      for (i = 0; i < f.length; i += 3) {
        var a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
        var x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; [a, b, c].forEach(function (o) { n[o] += x; n[o + 1] += y; n[o + 2] += z; });
      }
      for (j = 0; j < n.length; j += 3) { var l = Math.hypot(n[j], n[j + 1], n[j + 2]) || 1; n[j] /= l; n[j + 1] /= l; n[j + 2] /= l; }
      function soften(n, times) {
        for (var pass = 0; pass < times; pass++) {
          var m = new Float32Array(n);
          for (i = 0; i < f.length; i += 3) for (j = 0; j < 3; j++) { var o = f[i + j] * 3, q1 = f[i + (j + 1) % 3] * 3; m[o] += n[q1]; m[o + 1] += n[q1 + 1]; m[o + 2] += n[q1 + 2]; }
          for (j = 0; j < n.length; j += 3) { var g = Math.hypot(m[j], m[j + 1], m[j + 2]) || 1; n[j] = m[j] / g; n[j + 1] = m[j + 1] / g; n[j + 2] = m[j + 2] / g; }
        }
        return n;
      }
      soften(n, 3); // soft normals, so dirt wipes off evenly
      return { v: v, n: n, f: f, s: soften(new Float32Array(n), 14) }; // s: softer still, so reflections flow over the body
    }
    var first = new Promise(function (ok) { if (document.readyState === 'complete') ok(); else { window.addEventListener('load', ok, { once: true }); setTimeout(ok, 2500); } });
    first.then(function () { floor.style.backgroundImage = 'url(' + FILES.floor + ')'; sponge.style.backgroundImage = 'url(' + FILES.sponge + ')'; });
    first.then(function () { return Promise.all([fetch(FILES.mesh).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }), load(FILES.mud), load(FILES.sheets[0]), load(FILES.sponge)]); }).then(function (r) {
      mesh = parse(r[0]); mudImg = r[1]; imgs[0] = r[2];
      var nv = mesh.v.length / 3; dirt = new Float32Array(nv).fill(1); count = new Uint8Array(nv); total = 0;
      for (var i = 0; i < nv; i++) if (mesh.n[i * 3 + 2] > -.45 && mesh.v[i * 3 + 2] > -.44) { count[i] = 1; total++; }
      if (!initGL()) { plain(); return; }
      load(FILES.move).then(function (im) { moveImg = im; if (G && gl) { G.move = tex(im, false); dirtMoved = true; wake(); } }).catch(function () {});
      var more = FILES.sheets.slice(1).map(function (s, i) { return load(s).then(function (im) { return function () { imgs[i + 1] = im; if (G && gl) { G.tex[i + 1] = tex(im, false); dirtMoved = true; wake(); } }; }).catch(function () { return function () {}; }); });
      // turning needs the other pictures: wait for them, but never longer than 2.5 s
      Promise.race([more.reduce(function (p, m) { return p.then(function () { return m; }).then(function (g) { return new Promise(function (ok) { setTimeout(function () { g(); ok(1); }, 16); }); }); }, Promise.resolve()), new Promise(function (ok) { setTimeout(ok, 900); })]).catch(function () {}).then(function () {
        if (!G) return; psi = calm ? POSE : POSE - 1.5; render(); labels(); el.classList.add('is-in');
        if (calm) { mode = 'play'; wake(); return; }
        dropT = 0; dropAt = last = performance.now(); wake(); setTimeout(puff, 640); setTimeout(function () { mode = 'play'; wake(); }, 1150);
      });
    }).catch(plain);
  }
  lbStep(d) {
    var n = (this._imgs || []).length; if (!n || this.state.lb < 0) return;
    this.setState({ lb: (this.state.lb + d + n) % n });
  }
  lockScroll() {
    try {
      var lb = this.state.lb >= 0, de = document.documentElement;
      if (lb !== !!this._lbOpen) {
        var bar = lb ? window.innerWidth - de.clientWidth : 0;
        de.style.overflow = lb ? 'hidden' : ''; de.style.paddingRight = bar > 0 ? bar + 'px' : '';
        this._lbOpen = lb;
      }
      if (lb) { var im = this._imgs || []; [1, -1].forEach(function (d) { var p = new Image(); p.src = im[(this.state.lb + d + im.length) % im.length]; }, this); }
    } catch (e) {}
    try {
      var open = !!(this.state.booking || this.state.legal);
      if (open && !this._wasOpen) { this._savedY = window.scrollY || 0; window.scrollTo({ top: 0, behavior: 'instant' }); }
      if (!open && this._wasOpen) { var y = this._savedY || 0; window.scrollTo({ top: y, behavior: 'instant' }); }
      this._wasOpen = open;
    } catch (e) {}
  }
  renderVals() {
    var accent = this.props.accent ?? '#D4AF37';
    var lang = this.state.lang || this.props.startLanguage || 'en';
    var self = this;

    var T = {
      en: {
        faqTitle: 'Questions and answers', fabLabel: 'Message me on WhatsApp', durPrefix: 'approx. ', durUnit: ' h', durNote: 'Times are averages. Extras, larger cars or heavy dirt can take longer.',
        gvTitle: 'Gift vouchers', gvSub: 'From 50 € to 500 €, for any package or extra. A good birthday present, or a gift for any other occasion. Pick an amount and message me, and I’ll get the voucher ready.', gvBtn: 'Request voucher', gvAmtLabel: 'Voucher amount', gvMsg: 'Hi, I would like a CCD Car Detailing gift voucher worth {amt} €.', gvTerms: 'Valid for 3 years · no cash payout', cancelNote: 'Can’t make it? Please cancel or move your appointment at least 24 hours in advance.', rvTitle: 'Google reviews', rvSub: 'Have I cleaned your car before? A short Google review helps me a lot.', rvBtn: 'Reviews on Google', igSub: 'Before and after photos, finished cars and a look at the work itself.', igBtn: 'Follow on Instagram', prTitle: 'Car care products', prSub: 'I also sell the products I use on your car, so you can clean it at home exactly the way I do. Message me and I’ll tell you which ones suit your car.', prBtn: 'Ask about products', prMsg: 'Hi, I am interested in the car care products you use. What can you recommend for my car?',
        faqs: [
          ['How long does a detail take?', 'On average: Exterior 1 hour, Basic 2.5 hours, Intensive 4 hours and Showroom 5 hours. Extras, larger cars or heavy dirt can take longer. I’ll tell you the exact time when I confirm your appointment.'],
          ['Where do I bring my car?', 'To Kaiserstraße 80 in Kaiserslautern-Einsiedlerhof. Mobile detailing at your home or workplace is coming soon.'],
          ['How do I book?', 'Tap “Book now”, choose your package, car and preferred date, and send the request via WhatsApp or email. I’ll confirm the date and the final price with you.'],
          ['Why can the final price change?', 'Bigger vehicles (SUVs, vans), pet hair, mould or heavy soiling take extra time. You always know the final price before I start.'],
          ['When are you open?', 'Mon – Fri: 8:00 am – 4:30 pm\nSaturday: 10:00 am – 2:00 pm\nSunday: rest day'],
          ['Do you also offer polishing and a ceramic spray sealant?', 'Yes, as extras for the paint. You can add them to the Exterior, Intensive and Showroom packages.'],
          ['What if I need to cancel?', 'Let me know at least 24 hours before your appointment and we’ll find a new date.'],
          ['How long is a gift voucher valid?', 'Vouchers are valid for 3 years and can be used for any package or extra. They can’t be paid out in cash.']
        ],
        navPackages: 'Packages', navAddons: 'Extras', navResults: 'Results', navContact: 'Contact', bookNow: 'Book now',
        tagline: 'Quality & Precision',
        heroTitle: 'Professional car detailing in Kaiserslautern',
        heroSub: 'Interior cleaning, exterior washing, polishing and paint protection. From a quick clean to the full program.',
        heroWa: 'Book via WhatsApp', washAlt: 'Blue BMW X6', washHint: 'Clean it with the sponge. Swipe the car to turn it.', washDone: 'All clean. Swipe to turn it.', washTurn: 'Turn the car: swipe or use the left and right arrow keys', washAuto: 'Wash it for me', washAgain: 'Make it dirty again', heroPrices: 'See prices', heroResults: 'See results', mobileBadge: 'Mobile detailing is coming soon',
        pkgTitle: 'Packages and prices',
        pkgSub: 'Exterior covers the outside, Basic the inside. Intensive includes both, and Showroom adds to Intensive. Prices are for standard cars. Surcharges are listed below.',
        bestsellerBadge: 'Bestseller',
        basicSub: 'The quick refresh', basicNote: 'Interior only', fullNote: 'Interior & exterior', extSub: 'Wash and wheels', premiumPromise: 'As close to new as it gets', extNote: 'Exterior only', extItems: ['Wheel restoration', 'Regular wash', 'Foam wash (2×)', 'Hand wash', 'Hand drying without water spots'], intensiveSub: 'The deep clean', premiumSub: 'The full program',
        basicItems: ['Vacuum interior', 'Clean surfaces', 'Inside windows', 'Clean floor mats', 'Door entry sills & seals'],
        intensiveItems: ['Everything from Basic', 'Everything from Exterior', 'Deep clean with steam', 'Seat shampooing', 'Interior finish', 'Detail cleaning'],
        premiumItems: ['Everything from Intensive', 'Headliner cleaning', 'Exterior waxing', 'Long-term protection (leather / textile)'],
        book: 'Book',
        addTitle: 'Extras and surcharges',
        addSub: 'Bigger car, pet hair or extra shine? Add what you need when you book. Polishing and ceramic spray sealant go with Exterior, Intensive and Showroom. I confirm the final price before I start.',
        from: 'from',
        addons: [
          ['Polishing', 'For a deep, glossy finish', 100],
          ['Ceramic spray sealant', 'Water-repellent protection and shine', 100],
          ['Pet hair removal', 'Thorough removal from seats and carpets', 30],
          ['SUVs & vans', 'Surcharge for larger vehicles', 30],
          ['Heavy soiling', 'Surcharge depending on the car’s condition', 30]
        ],
        howTitle: 'How it works',
        steps: [
          ['Send a request', 'Click “Book now”, pick your package, car and extras, and send me the request by WhatsApp or email.'],
          ['Drop off your car', 'Bring it to Kaiserstraße 80 in Einsiedlerhof at your booked time.'],
          ['Pick it up', 'I’ll let you know when your car is ready to collect.']
        ],
        dtTitle: 'More photos', dtHint: 'Tap a photo to enlarge it', lbPrev: 'Previous photo', lbNext: 'Next photo', lbClose: 'Close', dtLabels: ['Cockpit', 'Steering wheel & dash', 'Driver door', 'Rear footwell', 'Boot', 'Rear console', 'Rear seats', 'Passenger door', 'Centre console', 'Gear selector', 'Passenger side', 'Passenger footwell', 'Driver’s seat & cockpit', 'Rear seats & sill'], resTitle: 'Before and after', before: 'before', after: 'after', beforeUp: 'Before', afterUp: 'After', rearTitle: 'Rear seats & footwell', frontTitle: 'Driver\u2019s seat & cockpit', passTitle: 'Passenger side', trunkTitle: 'Boot', swipeHint: 'Drag the gold handle to compare', sliderLabel: 'before / after comparison',
        soonTitle: 'Mobile detailing is coming',
        soonSub: 'Soon I’ll be able to clean your car at your home or workplace. I’ll announce it on Instagram.',
        soonBtn: 'Ask about mobile service', igFollow: 'Follow @ccd_detailing_',
        ctTitle: 'Contact and booking',
        ctSub: 'WhatsApp is the fastest way to reach me. I’ll reply with a time and the final price.',
        owner: 'Owner: Darius-Constantin Cherascu', hours: 'Opening hours:\nMon – Fri: 8:00 am – 4:30 pm\nSaturday: 10:00 am – 2:00 pm\nSunday: Rest day',
        waCta: 'Send a message', phone: 'Phone', email: 'Email', address: 'Address', mapShow: 'Show map', mapNote: 'Loads Google Maps. Google receives data such as your IP address.', mapOpen: 'Open route in Google Maps', mapDir: 'Get directions',
        credit: '3D model:', credit2: ', edited.', footer: 'Car Detailing · Quality & Precision', legalNote: 'Legal information is provided in German.',
        heroBook: 'Book now',
        bkTitle: 'Request an appointment', bkBack: 'Back',
        bkSub: 'Choose a package, tell me about your car and send the request. I’ll confirm the date and the final price.',
        s1: '1 · Package', s2: '2 · Your car', s3: '3 · Condition of your car', sAdd: 'Extras (optional)', s4: 'Preferred date', s5: 'Your details',
        vehicles: [['cabrio', 'Convertible / Roadster', '', 0], ['suv', 'SUV / Off-road / Pickup', '+30 € surcharge', 30], ['small', 'Small car', '', 0], ['estate', 'Estate', '', 0], ['sedan', 'Sedan', '', 0], ['coupe', 'Sports car / Coupé', '', 0], ['van', 'Van / Minibus', '+30 € surcharge', 30], ['other', 'Other vehicle type', 'Please describe it in the notes', 0]],
        modelLabel: 'Make & model (optional)', modelPh: 'e.g. VW Golf 7',
        condNote: 'Tick what applies to your car. It helps me plan the time and price.',
        addNote: 'Want more shine and protection? Add it to your package here.',
        extras: [
          ['pet', 'Pet hair', 'Dog or cat hair in seats and carpets', 30, true],
          ['mold', 'Mould / bad odour', 'Mould spots, musty or smoke smell', 20, true],
          ['dirt', 'Heavy soiling', 'Mud, sand, stains, very dirty car', 30, false],
          ['polish', 'Polishing', 'Deep, glossy finish for the paint', 100, false, true],
          ['ceramic', 'Ceramic spray sealant', 'Water-repellent protection and shine for the paint', 100, false, true]
        ],
        onRequest: 'on request', dateLabel: 'Date', slotLabel: 'Time of day', wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], calPrev: 'Previous month', calNext: 'Next month',
        slots: ['Flexible', 'Morning (8:00–12:00)', 'Afternoon (12:00–16:30)'], satSlot: 'Saturday (10:00–14:00)',
        hoursShort: 'Mon–Fri 8:00–16:30 · Sat 10:00–14:00 · Sun closed',
        sundayWarn: 'I’m closed on Sundays. Please pick another day.',
        nameLabel: 'Name', phoneLabel: 'Phone / WhatsApp', notesLabel: 'Anything else? (optional)', notesPh: 'e.g. stain on the back seat, child seat, pick-up time…',
        sumTitle: 'Your request', sumTotal: 'Estimated price', sumHint: 'I confirm the final price before I start.', moldHint: '+ mould treatment on request',
        sendWa: 'Send via WhatsApp', sendMail: 'Send via email',
        missing: 'Please add: ', mPkg: 'package', mVeh: 'vehicle type', mName: 'name', mPhone: 'a valid phone number', mSun: 'a day other than Sunday',
        sentTitle: 'One more tap', sentText: 'WhatsApp or your email app should now be open with your request filled in. Press send there, otherwise I won’t receive it.',
        kPkg: 'Package', kCar: 'Car', kCond: 'Condition', kCondNone: 'nothing ticked', kExtras: 'Extras', kDate: 'Date', kNone: 'none', kFlex: 'flexible', kOpen: 'not chosen yet',
        msgHi: 'Hi Darius, I’d like to book a detail with CCD:', msgName: 'Name', msgPhone: 'Phone', msgNotes: 'Notes', msgPrice: 'Estimated price', mailSubject: 'Booking request'
      },
      de: {
        faqTitle: 'Fragen und Antworten', fabLabel: 'Schreib mir auf WhatsApp', durPrefix: 'ca. ', durUnit: ' Std.', durNote: 'Die Zeiten sind Durchschnittswerte. Extras, größere Autos oder starke Verschmutzung können länger dauern.',
        gvTitle: 'Gutscheine', gvSub: 'Von 50 € bis 500 €, für jedes Paket und alle Extras. Ein gutes Geschenk zum Geburtstag oder zu jedem anderen Anlass. Wähl einen Betrag und schreib mir, dann mache ich den Gutschein fertig.', gvBtn: 'Gutschein anfragen', gvAmtLabel: 'Gutscheinbetrag', gvMsg: 'Hallo, ich hätte gerne einen Gutschein von CCD Car Detailing über {amt} €.', gvTerms: '3 Jahre gültig · keine Barauszahlung', cancelNote: 'Du kannst nicht? Bitte sag deinen Termin mindestens 24 Stunden vorher ab oder verschieb ihn.', rvTitle: 'Google-Bewertungen', rvSub: 'Habe ich dein Auto schon einmal gereinigt? Eine kurze Google-Bewertung hilft mir sehr.', rvBtn: 'Bewertungen auf Google', igSub: 'Vorher-Nachher-Fotos, fertige Autos und Einblicke in die Arbeit.', igBtn: 'Auf Instagram folgen', prTitle: 'Pflegeprodukte', prSub: 'Ich verkaufe auch die Produkte, die ich bei deinem Auto verwende. So kannst du es zu Hause genauso reinigen wie ich. Schreib mir, und ich sage dir, welche zu deinem Auto passen.', prBtn: 'Produkte anfragen', prMsg: 'Hallo, ich interessiere mich für die Pflegeprodukte, die du verwendest. Was kannst du mir für mein Auto empfehlen?',
        faqs: [
          ['Wie lange dauert eine Aufbereitung?', 'Im Durchschnitt: Exterior 1 Stunde, Basic 2,5 Stunden, Intensive 4 Stunden und Showroom 5 Stunden. Extras, größere Autos oder starke Verschmutzung können länger dauern. Die genaue Dauer sage ich dir, wenn ich deinen Termin bestätige.'],
          ['Wohin bringe ich mein Auto?', 'In die Kaiserstraße 80 in Kaiserslautern-Einsiedlerhof. Mobile Aufbereitung bei dir zu Hause oder auf der Arbeit kommt bald.'],
          ['Wie buche ich?', 'Tippe auf „Jetzt buchen“, wähle Paket, Auto und Wunschtermin und schick die Anfrage per WhatsApp oder E-Mail. Termin und Endpreis bestätige ich dir.'],
          ['Warum kann sich der Endpreis ändern?', 'Größere Fahrzeuge (SUVs, Vans), Tierhaare, Schimmel oder starke Verschmutzung brauchen mehr Zeit. Den Endpreis kennst du immer, bevor ich anfange.'],
          ['Wann hast du geöffnet?', 'Mo – Fr: 8:00 – 16:30 Uhr\nSamstag: 10:00 – 14:00 Uhr\nSonntag: Ruhetag'],
          ['Bietest du auch Politur und Keramik-Sprühversiegelung an?', 'Ja, als Extras für den Lack. Du kannst sie zu den Paketen Exterior, Intensive und Showroom dazubuchen.'],
          ['Was, wenn ich absagen muss?', 'Sag mir mindestens 24 Stunden vor deinem Termin Bescheid, dann finden wir einen neuen.'],
          ['Wie lange ist ein Gutschein gültig?', 'Gutscheine sind 3 Jahre gültig und für jedes Paket und alle Extras einlösbar. Eine Barauszahlung ist nicht möglich.']
        ],
        navPackages: 'Pakete', navAddons: 'Extras', navResults: 'Ergebnisse', navContact: 'Kontakt', bookNow: 'Jetzt buchen',
        tagline: 'Qualität & Präzision',
        heroTitle: 'Professionelle Fahrzeugaufbereitung in Kaiserslautern',
        heroSub: 'Innenreinigung, Außenwäsche, Politur und Lackschutz. Von der schnellen Reinigung bis zum kompletten Programm.',
        heroWa: 'Per WhatsApp buchen', washAlt: 'Blauer BMW X6', washHint: 'Mach es mit dem Schwamm sauber. Zum Drehen übers Auto wischen.', washDone: 'Alles sauber. Zum Drehen wischen.', washTurn: 'Auto drehen: wischen oder Pfeiltasten links und rechts', washAuto: 'Für mich waschen', washAgain: 'Wieder dreckig machen', heroPrices: 'Preise ansehen', heroResults: 'Ergebnisse ansehen', mobileBadge: 'Mobile Aufbereitung kommt bald',
        pkgTitle: 'Pakete und Preise',
        pkgSub: 'Exterior ist für außen, Basic für innen. Intensive enthält beides, Showroom baut auf Intensive auf. Die Preise gelten für normale PKW. Zuschläge stehen weiter unten.',
        bestsellerBadge: 'Bestseller',
        basicSub: 'Die schnelle Auffrischung', basicNote: 'Nur Innenraum', fullNote: 'Innen & außen', extSub: 'Wäsche und Felgen', premiumPromise: 'So nah an neu wie möglich', extNote: 'Nur außen', extItems: ['Felgen aufbereiten', 'Normale Wäsche', 'Schaumwäsche (2×)', 'Handwäsche', 'Handtrocknung ohne Wasserflecken'], intensiveSub: 'Die Tiefenreinigung', premiumSub: 'Das volle Programm',
        basicItems: ['Innenraum saugen', 'Oberflächen reinigen', 'Scheiben innen', 'Fußmatten reinigen', 'Einstiegsleisten & Dichtungen'],
        intensiveItems: ['Alles aus Basic', 'Alles aus Exterior (Außenwäsche)', 'Tiefenreinigung mit Dampf', 'Sitze shampoonieren', 'Innenraum-Finish', 'Detailreinigung'],
        premiumItems: ['Alles aus Intensive', 'Himmelreinigung', 'Außen wachsen', 'Langzeitschutz (Leder / Textil)'],
        book: 'buchen',
        addTitle: 'Extras und Zuschläge',
        addSub: 'Größeres Auto, Tierhaare oder extra Glanz? Wähl bei der Buchung aus, was du brauchst. Politur und Keramik-Sprühversiegelung gibt es zu Exterior, Intensive und Showroom. Den Endpreis bestätige ich dir, bevor ich anfange.',
        from: 'ab',
        addons: [
          ['Politur', 'Für tiefen Hochglanz', 100],
          ['Keramik-Sprühversiegelung', 'Wasserabweisender Schutz und Glanz', 100],
          ['Tierhaarentfernung', 'Gründlich aus Sitzen und Teppichen', 30],
          ['SUVs & Transporter', 'Zuschlag für größere Fahrzeuge', 30],
          ['Starke Verschmutzung', 'Zuschlag je nach Fahrzeugzustand', 30]
        ],
        howTitle: 'So läuft es ab',
        steps: [
          ['Anfrage senden', 'Klick auf „Jetzt buchen“, wähl Paket, Auto und Extras und schick mir die Anfrage per WhatsApp oder E-Mail.'],
          ['Auto vorbeibringen', 'Bring es zum vereinbarten Termin in die Kaiserstraße 80 in Einsiedlerhof.'],
          ['Auto abholen', 'Ich sage dir Bescheid, sobald dein Auto fertig ist.']
        ],
        dtTitle: 'Weitere Fotos', dtHint: 'Tippe auf ein Foto, um es zu vergrößern', lbPrev: 'Vorheriges Foto', lbNext: 'Nächstes Foto', lbClose: 'Schließen', dtLabels: ['Cockpit', 'Lenkrad & Armaturen', 'Fahrertür', 'Fußraum hinten', 'Kofferraum', 'Mittelkonsole hinten', 'Rückbank', 'Beifahrertür', 'Mittelkonsole', 'Schalthebel', 'Beifahrerseite', 'Beifahrerfußraum', 'Fahrersitz & Cockpit', 'Rückbank & Einstieg'], resTitle: 'Vorher und nachher', before: 'vorher', after: 'nachher', beforeUp: 'Vorher', afterUp: 'Nachher', rearTitle: 'Rückbank & Fußraum', frontTitle: 'Fahrersitz & Cockpit', passTitle: 'Beifahrerseite', trunkTitle: 'Kofferraum', swipeHint: 'Zieh am goldenen Regler, um zu vergleichen', sliderLabel: 'Vorher-Nachher-Vergleich',
        soonTitle: 'Mobile Aufbereitung kommt',
        soonSub: 'Bald kann ich dein Auto bei dir zu Hause oder auf der Arbeit reinigen. Auf Instagram sage ich Bescheid, wenn es losgeht.',
        soonBtn: 'Nach mobilem Service fragen', igFollow: 'Folge @ccd_detailing_',
        ctTitle: 'Kontakt und Termin',
        ctSub: 'Am schnellsten erreichst du mich per WhatsApp. Ich melde mich mit einem Termin und dem Endpreis.',
        owner: 'Inhaber: Darius-Constantin Cherascu', hours: 'Öffnungszeiten:\nMo – Fr: 8:00 – 16:30 Uhr\nSamstag: 10:00 – 14:00 Uhr\nSonntag: Ruhetag',
        waCta: 'Nachricht senden', phone: 'Telefon', email: 'E-Mail', address: 'Adresse', mapShow: 'Karte anzeigen', mapNote: 'Lädt Google Maps. Dabei erhält Google Daten wie deine IP-Adresse.', mapOpen: 'Route in Google Maps öffnen', mapDir: 'Route planen',
        credit: '3D-Modell:', credit2: ', bearbeitet.', footer: 'Fahrzeugaufbereitung · Qualität & Präzision', legalNote: '',
        heroBook: 'Jetzt buchen',
        bkTitle: 'Termin anfragen', bkBack: 'Zurück',
        bkSub: 'Wähl ein Paket, beschreib kurz dein Auto und schick die Anfrage ab. Termin und Endpreis bestätige ich dir.',
        s1: '1 · Paket', s2: '2 · Dein Auto', s3: '3 · Zustand deines Autos', sAdd: 'Extras (optional)', s4: 'Wunschtermin', s5: 'Deine Daten',
        vehicles: [['cabrio', 'Cabrio / Roadster', '', 0], ['suv', 'Geländewagen / Pickup / SUV', '+30 € Zuschlag', 30], ['small', 'Kleinwagen', '', 0], ['estate', 'Kombi', '', 0], ['sedan', 'Limousine', '', 0], ['coupe', 'Sportwagen / Coupé', '', 0], ['van', 'Van / Minibus', '+30 € Zuschlag', 30], ['other', 'Anderer Fahrzeugtyp', 'Bitte in den Anmerkungen beschreiben', 0]],
        modelLabel: 'Marke & Modell (optional)', modelPh: 'z. B. VW Golf 7',
        condNote: 'Kreuz an, was auf dein Auto zutrifft. So kann ich Zeit und Preis besser planen.',
        addNote: 'Mehr Glanz und Schutz? Hier kannst du es zu deinem Paket dazubuchen.',
        extras: [
          ['pet', 'Tierhaare', 'Hunde- oder Katzenhaare in Sitzen und Teppichen', 30, true],
          ['mold', 'Schimmel / starker Geruch', 'Schimmelflecken, muffiger oder Rauchgeruch', 20, true],
          ['dirt', 'Starke Verschmutzung', 'Schlamm, Sand, Flecken, sehr dreckiges Auto', 30, false],
          ['polish', 'Politur', 'Tiefer Hochglanz für den Lack', 100, false, true],
          ['ceramic', 'Keramik-Sprühversiegelung', 'Wasserabweisender Schutz und Glanz für den Lack', 100, false, true]
        ],
        onRequest: 'auf Anfrage', dateLabel: 'Datum', slotLabel: 'Tageszeit', wd: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], calPrev: 'Vorheriger Monat', calNext: 'Nächster Monat',
        slots: ['Flexibel', 'Vormittag (8:00–12:00)', 'Nachmittag (12:00–16:30)'], satSlot: 'Samstag (10:00–14:00)',
        hoursShort: 'Mo–Fr 8:00–16:30 · Sa 10:00–14:00 · So Ruhetag',
        sundayWarn: 'Sonntags habe ich geschlossen. Bitte wähl einen anderen Tag.',
        nameLabel: 'Name', phoneLabel: 'Telefon / WhatsApp', notesLabel: 'Noch etwas? (optional)', notesPh: 'z. B. Fleck auf der Rückbank, Kindersitz, Abholzeit…',
        sumTitle: 'Deine Anfrage', sumTotal: 'Voraussichtlicher Preis', sumHint: 'Den Endpreis bestätige ich dir, bevor ich anfange.', moldHint: '+ Schimmelbehandlung auf Anfrage',
        sendWa: 'Per WhatsApp senden', sendMail: 'Per E-Mail senden',
        missing: 'Bitte noch angeben: ', mPkg: 'Paket', mVeh: 'Fahrzeugtyp', mName: 'Name', mPhone: 'eine gültige Telefonnummer', mSun: 'einen anderen Tag als Sonntag',
        sentTitle: 'Nur noch absenden', sentText: 'WhatsApp oder dein E-Mail-Programm sollte jetzt mit deiner Anfrage offen sein. Tipp dort auf Senden, sonst kommt sie nicht bei mir an.',
        kPkg: 'Paket', kCar: 'Auto', kCond: 'Zustand', kCondNone: 'nichts angekreuzt', kExtras: 'Extras', kDate: 'Termin', kNone: 'keine', kFlex: 'flexibel', kOpen: 'noch nicht gewählt',
        msgHi: 'Hallo Darius, ich möchte gerne einen Termin bei CCD buchen:', msgName: 'Name', msgPhone: 'Telefon', msgNotes: 'Anmerkungen', msgPrice: 'Voraussichtlicher Preis', mailSubject: 'Buchungsanfrage'
      }
    };
    var t = T[lang] || T.en;
    this._t = t;

    var checkStyle = 'display: flex; gap: 12px; align-items: flex-start';
    var strongStyle = checkStyle + '; color: #F2F2F2; font-weight: 600';
    function items(list, boldFirst) {
      return list.map(function (txt, i) { return { text: txt, style: i < (boldFirst || 0) ? strongStyle : checkStyle }; });
    }
    var cardBase = 'border-radius: 14px; padding: 32px 24px; display: flex; flex-direction: column; gap: 20px; position: relative';
    var outlineBtn = 'text-align: center; background: transparent; border: 1px solid #5A5A5A; color: #F2F2F2; font: inherit; font-size: 16px; font-weight: 600; padding: 16px 20px; min-height: 44px; border-radius: 6px; cursor: pointer';
    var solidBtn = 'text-align: center; background: ' + accent + '; border: 0; color: #0A0A0A; font: inherit; font-size: 16px; font-weight: 600; padding: 16px 20px; min-height: 44px; border-radius: 6px; cursor: pointer';
    function btnLabel(name) { return lang === 'de' ? name + ' ' + t.book : t.book + ' ' + name; }

    var packages = [
      { name: 'EXTERIOR', sub: t.extSub, note: t.extNote, price: '50', items: items(t.extItems), featured: false,
        cardStyle: 'background: #0E0E0E; border: 1px solid #2A2A2A; ' + cardBase, btn: btnLabel(lang === 'de' ? 'Außen' : 'Exterior'), btnStyle: outlineBtn },
      { name: 'BASIC', sub: t.basicSub, note: t.basicNote, price: '80', items: items(t.basicItems), featured: false,
        cardStyle: 'background: #0E0E0E; border: 1px solid #2A2A2A; ' + cardBase, btn: btnLabel('Basic'), btnStyle: outlineBtn },
      { name: 'INTENSIVE', sub: t.intensiveSub, note: t.fullNote, price: '150', items: items(t.intensiveItems, 2), featured: true,
        cardStyle: 'background: #121008; border: 2px solid ' + accent + '; ' + cardBase, btn: btnLabel('Intensive'), btnStyle: solidBtn },
      { name: 'SHOWROOM', sub: t.premiumSub, note: t.fullNote, promise: t.premiumPromise, price: '200', items: items(t.premiumItems, 1), featured: false,
        cardStyle: 'background: #0E0E0E; border: 1px solid #2A2A2A; ' + cardBase, btn: btnLabel('Showroom'), btnStyle: outlineBtn }
    ];
    // Average package durations in hours (Darius, 2026-12-25); '' hides the line on the card
    var DURATION = { EXTERIOR: 1, BASIC: 2.5, INTENSIVE: 4, SHOWROOM: 5 };
    packages.forEach(function (pk) {
      pk.time = DURATION[pk.name] ? t.durPrefix + (lang === 'de' ? String(DURATION[pk.name]).replace('.', ',') : DURATION[pk.name]) + t.durUnit : '';
    });
    packages.forEach(function (pk) {
      pk.cls = pk.featured ? 'ccd-pkg ccd-pkg--featured' : 'ccd-pkg';
      pk.btnClass = pk.btnStyle === solidBtn ? 'ccd-btn ccd-btn--gold' : 'ccd-btn ccd-btn--ghost';
    });

    // ---------- BOOKING ----------
    function openBooking(pkgName) {
      var nextBk = Object.assign({}, self.state.bk || {});
      if (pkgName) nextBk.pkg = pkgName;
      self.setState({ booking: true, bk: nextBk, bkErr: false, bkSent: false });
    }
    packages.forEach(function (p) { p.open = function () { openBooking(p.name); }; });

    var bk = this.state.bk || {};
    var nowD = new Date(), p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    // a tab left open for days must not keep a date that has passed
    if (bk.date && bk.date < nowD.getFullYear() + '-' + p2(nowD.getMonth() + 1) + '-' + p2(nowD.getDate())) bk = Object.assign({}, bk, { date: '' });
    var ex = bk.extras || {};
    function upd(patch) { self.setState({ bk: Object.assign({}, self.state.bk || {}, patch), bkSent: false }); }
    function field(name) { return function (e) { var patch = {}; patch[name] = e.target.value; upd(patch); }; }
    var optBase = 'display: flex; flex-direction: column; align-items: flex-start; gap: 4px; text-align: left; font: inherit; color: #F2F2F2; cursor: pointer; border-radius: 10px; padding: 16px 20px; min-height: 44px; ';
    var optOff = optBase + 'background: #0E0E0E; border: 1px solid #2A2A2A';
    var optOn = optBase + 'background: #121008; border: 1px solid ' + accent + '; box-shadow: inset 0 0 0 1px ' + accent;

    var pkgPrice = {};
    packages.forEach(function (p) { pkgPrice[p.name] = Number(p.price); });
    var bkPkgs = packages.map(function (p) {
      var on = bk.pkg === p.name;
      return { name: p.name, sub: p.note, price: p.price + ' €', pressed: on ? 'true' : 'false', style: on ? optOn : optOff,
        pick: function () { upd({ pkg: p.name }); } };
    });
    var vehObj = null;
    var ICONS = {
      cabrio: 'M113.2 63.5 110.2 63.7 108.2 63.5 105.2 62.7 103.0 61.6 101.2 60.5 99.1 58.5 98.1 57.2 96.5 54.7 95.8 54.4 94.8 54.3 50.8 54.3 50.0 54.7 48.5 57.0 46.4 59.5 43.7 61.5 41.2 62.7 39.5 63.1 38.0 63.6 35.8 63.7 33.2 63.5 30.2 62.7 28.0 61.7 25.2 59.7 23.2 57.5 21.5 54.7 20.5 54.4 16.0 53.8 13.2 52.6 11.5 51.6 10.2 50.6 8.2 48.5 7.1 47.0 6.1 45.2 5.7 43.8 5.1 42.5 4.7 40.5 4.1 38.5 3.8 36.8 3.1 34.8 2.8 32.9 2.1 31.2 2.0 29.5 2.2 28.1 3.2 26.0 4.2 25.0 5.5 24.2 7.0 23.6 8.0 23.1 9.5 22.7 10.8 22.1 12.2 21.7 13.5 21.1 14.8 20.8 16.0 20.1 17.5 19.7 18.8 19.1 20.2 18.7 21.5 18.1 22.8 17.7 24.0 17.1 25.4 16.8 26.5 16.2 28.0 15.8 29.5 15.1 30.0 15.1 30.5 15.3 32.2 16.7 35.5 18.7 38.8 19.8 39.5 19.8 39.9 19.5 39.9 19.2 39.8 18.2 39.3 17.0 39.3 16.5 39.5 16.2 42.5 15.1 44.2 14.7 44.8 14.9 45.2 15.5 46.6 19.2 46.9 19.8 47.2 19.9 58.2 20.0 59.0 19.8 59.2 19.2 58.7 17.2 58.1 15.8 58.1 15.2 58.2 14.9 59.2 14.2 61.2 13.7 62.8 13.0 63.2 13.0 63.5 13.1 63.8 13.5 64.8 16.0 65.1 17.5 65.9 19.5 66.5 20.0 87.5 20.0 88.5 19.9 88.8 19.5 88.6 19.0 85.4 16.5 78.2 10.5 78.1 10.2 78.0 9.5 78.2 9.0 81.0 5.8 81.2 5.6 81.8 5.6 82.5 6.0 99.2 19.9 100.8 20.7 103.0 21.1 104.8 21.7 107.0 22.1 108.8 22.7 111.0 23.1 112.8 23.7 115.0 24.1 116.8 24.7 119.0 25.1 120.8 25.7 123.0 26.1 124.5 26.6 126.5 27.1 128.8 28.1 130.5 29.1 131.8 30.1 134.6 33.0 135.6 34.2 136.6 35.8 137.7 38.2 138.5 41.3 138.8 43.0 138.8 53.0 138.8 53.6 138.5 54.1 138.2 54.3 137.8 54.3 125.5 54.3 125.0 54.7 124.2 55.7 123.7 56.8 122.5 58.3 121.4 59.5 120.0 60.6 118.5 61.6 116.5 62.6 113.2 63.5ZM132.0 48.0 132.5 47.7 132.7 47.2 132.7 44.5 132.4 42.5 131.7 40.0 130.7 38.0 129.5 36.5 128.3 35.2 126.8 34.1 124.8 33.0 123.2 32.7 122.0 32.2 119.2 31.6 117.5 31.0 115.2 30.6 113.8 30.1 111.5 29.7 109.5 29.0 107.2 28.6 105.8 28.1 103.5 27.7 101.8 27.1 99.5 26.7 97.8 26.2 41.2 26.1 38.2 25.9 36.5 25.6 35.5 25.1 33.8 24.6 31.5 23.5 29.5 22.2 28.8 22.0 28.2 22.1 27.0 22.7 25.8 23.0 24.5 23.7 23.2 24.0 22.0 24.6 20.5 25.0 19.2 25.6 17.8 26.0 13.8 27.7 12.5 28.0 11.2 28.6 9.8 29.0 9.0 29.5 8.4 30.2 9.0 33.2 9.6 35.0 10.0 37.0 10.7 39.0 11.0 40.7 12.0 43.2 13.1 44.8 15.0 46.5 17.0 47.6 17.8 47.9 19.2 48.0 19.8 47.8 20.0 47.5 21.0 43.0 22.1 40.5 23.1 39.0 24.2 37.6 25.8 36.2 27.0 35.2 28.5 34.2 31.0 33.2 32.2 32.9 35.5 32.6 38.8 32.9 40.4 33.2 42.5 34.1 44.2 35.1 46.6 37.0 48.5 39.2 49.6 41.0 50.7 43.8 51.2 47.2 51.6 47.8 52.2 48.1 94.2 48.1 94.8 47.8 95.0 47.5 95.2 46.0 96.0 42.9 97.1 40.5 98.1 39.0 99.9 37.0 102.2 35.0 103.8 34.1 105.2 33.6 106.2 33.1 107.2 32.9 110.8 32.6 115.0 33.1 117.5 34.1 119.5 35.2 120.8 36.2 122.5 38.0 123.5 39.2 124.6 41.0 125.6 43.5 126.2 47.0 126.5 47.7 127.0 48.0 127.8 48.1 132.0 48.0ZM36.4 57.5 37.5 57.3 39.8 56.7 41.5 55.6 42.7 54.5 43.5 53.4 44.6 51.2 44.8 50.5 45.0 48.2 44.9 46.0 44.6 45.0 43.6 43.0 42.6 41.8 40.5 40.0 38.8 39.2 37.8 38.9 35.5 38.8 33.5 38.9 32.8 39.1 30.8 40.1 29.3 41.2 28.2 42.5 26.9 44.8 26.4 47.2 26.4 49.0 27.1 52.0 28.0 53.5 30.0 55.6 32.2 56.9 34.8 57.5 36.4 57.5ZM111.5 57.5 114.8 56.7 116.5 55.6 117.4 54.8 118.6 53.2 119.6 51.2 119.8 50.5 120.0 48.0 119.9 46.0 119.6 45.0 118.6 43.0 117.6 41.8 115.5 40.0 113.8 39.2 112.8 38.9 110.5 38.8 108.5 38.9 107.8 39.2 105.8 40.1 104.3 41.2 103.0 42.8 102.1 44.2 101.9 44.8 101.5 46.8 101.3 48.2 101.4 49.0 102.1 52.0 103.0 53.5 104.1 54.8 105.0 55.6 107.2 56.9 110.0 57.5 111.5 57.5Z',
      suv: 'M113.2 63.5 110.5 63.7 109.0 63.6 104.8 62.5 103.0 61.6 101.3 60.5 99.1 58.5 98.1 57.2 96.5 54.7 95.8 54.4 95.0 54.3 57.0 54.3 56.5 54.5 56.1 54.8 54.5 57.4 53.6 58.5 52.5 59.6 51.2 60.6 49.8 61.6 47.8 62.6 44.2 63.5 42.0 63.7 39.8 63.6 36.2 62.6 34.0 61.5 31.3 59.5 30.1 58.2 27.5 54.5 27.0 54.3 24.5 54.1 22.0 53.7 19.2 52.6 17.3 51.5 15.1 49.5 13.2 47.2 12.5 45.8 11.8 45.1 11.0 44.9 7.0 44.9 5.8 44.7 3.8 43.6 2.2 41.9 1.7 40.5 1.4 37.8 1.4 21.0 1.5 19.5 2.0 17.2 2.9 16.0 3.7 15.2 5.8 14.1 7.2 13.9 11.0 13.9 11.8 13.6 12.7 12.5 13.1 11.2 13.7 10.5 14.1 9.2 14.8 8.3 17.0 3.5 18.2 1.8 19.7 0.2 21.2 -0.8 24.5 -1.8 85.8 -1.9 87.8 -1.7 91.5 -0.9 93.8 0.2 96.5 2.2 98.5 4.5 105.1 12.8 106.2 14.0 107.8 14.7 113.0 16.1 114.2 16.7 116.2 17.1 117.5 17.7 119.5 18.1 121.2 18.8 123.0 19.1 124.5 19.8 126.0 20.1 127.2 20.7 128.5 21.1 130.2 22.1 131.5 23.1 132.8 24.1 134.5 26.0 135.5 27.2 136.6 29.0 137.7 31.5 138.6 35.0 138.8 36.5 138.8 53.0 138.8 53.6 138.5 54.1 138.2 54.3 137.8 54.3 125.5 54.4 124.8 55.0 122.5 58.3 120.0 60.6 118.5 61.6 116.7 62.5 113.2 63.5ZM132.0 48.0 132.5 47.7 132.7 47.0 132.6 36.5 131.7 33.0 130.6 31.0 129.6 29.8 128.0 28.2 126.5 27.1 124.2 26.0 122.5 25.6 121.2 25.0 119.5 24.7 117.8 24.0 116.2 23.7 114.5 23.0 112.8 22.6 111.2 22.0 109.5 21.7 107.7 21.0 105.2 20.4 104.5 20.4 102.9 21.0 101.8 21.7 99.5 22.6 98.2 22.9 95.8 23.0 36.2 23.0 32.8 22.8 32.0 22.5 30.5 21.6 29.3 20.2 29.0 19.5 28.3 17.0 28.4 16.2 29.1 13.8 32.6 7.0 33.2 5.5 33.3 5.0 33.0 4.5 32.0 4.3 25.8 4.3 24.2 4.7 23.3 5.2 22.2 7.0 21.7 8.2 21.0 9.2 20.7 10.2 17.0 17.4 16.9 19.5 16.9 36.8 17.1 40.8 18.0 43.2 19.1 44.8 20.1 45.8 21.2 46.7 23.5 47.8 25.5 48.0 26.0 47.8 26.3 47.5 27.0 43.5 28.1 41.0 29.2 39.1 31.0 37.1 32.0 36.2 33.2 35.2 35.0 34.2 37.5 33.1 38.8 32.9 42.0 32.6 45.9 33.0 48.6 34.0 50.5 35.1 52.8 37.0 54.6 39.0 55.7 40.8 56.7 43.0 57.5 47.2 57.8 47.8 58.2 48.0 58.8 48.1 94.2 48.1 94.8 47.9 95.0 47.5 95.2 46.0 96.0 42.9 97.1 40.5 98.1 39.0 99.2 37.6 100.6 36.2 102.2 35.0 103.8 34.2 106.2 33.2 108.0 32.8 111.0 32.6 114.8 33.0 117.4 34.0 119.5 35.2 121.6 37.0 123.6 39.2 124.7 41.2 125.7 43.8 126.2 47.0 126.5 47.8 127.5 48.1 131.2 48.1 132.0 48.0ZM48.5 16.8 48.9 16.2 49.1 14.2 49.8 11.2 50.1 8.2 50.7 6.0 50.7 5.2 50.5 4.8 50.0 4.4 49.2 4.3 41.8 4.3 41.1 4.5 40.1 5.5 39.6 6.8 38.1 9.5 37.7 10.5 37.1 11.5 36.6 12.8 36.0 13.7 35.6 14.8 34.9 15.8 34.9 16.5 35.2 16.9 35.8 16.9 47.8 16.9 48.5 16.8ZM71.6 16.8 71.9 16.2 71.8 15.8 71.1 14.2 70.8 12.7 70.1 11.2 69.7 9.5 69.1 8.2 68.6 6.2 68.0 5.0 67.5 4.4 67.0 4.3 59.5 4.3 57.8 4.4 57.2 4.6 56.9 5.5 56.1 10.0 55.6 13.5 55.1 15.8 55.1 16.2 55.2 16.6 55.8 16.8 56.5 16.9 70.8 16.9 71.6 16.8ZM97.6 16.8 98.5 16.3 99.1 15.8 99.1 15.2 98.9 14.8 93.5 8.1 91.5 6.1 89.8 5.1 87.0 4.4 85.5 4.3 75.8 4.3 75.2 4.4 74.9 4.8 74.8 5.5 75.0 6.4 75.7 8.0 76.1 9.8 76.7 11.0 77.0 12.5 77.7 14.0 78.2 16.0 78.8 16.7 79.2 16.9 80.0 16.9 95.5 16.9 97.6 16.8ZM10.2 38.8 10.5 38.6 10.7 38.2 10.8 37.5 10.8 21.0 10.6 20.2 10.2 20.0 8.8 19.9 8.0 20.1 7.6 20.8 7.6 38.0 7.8 38.5 8.2 38.8 10.2 38.8ZM42.9 57.5 46.0 56.7 47.8 55.6 48.7 54.8 49.7 53.5 50.8 51.2 51.3 48.8 51.3 47.5 50.7 44.5 49.7 42.8 48.1 41.0 46.8 40.0 44.5 39.0 42.5 38.8 40.0 38.9 39.0 39.2 37.0 40.1 35.6 41.2 34.0 43.1 33.2 44.8 32.9 45.5 32.7 48.0 32.9 50.5 33.1 51.2 34.1 53.2 35.0 54.5 36.2 55.6 38.2 56.8 41.0 57.5 42.9 57.5ZM111.7 57.5 114.5 56.8 116.2 55.7 117.7 54.5 118.6 53.2 119.6 51.2 119.9 50.5 120.0 48.0 119.8 45.5 118.6 43.0 117.0 41.2 115.5 40.0 113.5 39.1 112.8 38.9 110.8 38.8 108.5 38.9 106.0 40.0 104.3 41.2 103.1 42.5 101.9 44.8 101.4 47.2 101.4 49.0 102.1 52.0 103.2 53.8 105.0 55.6 106.5 56.6 107.2 56.9 109.8 57.5 111.7 57.5Z',
      small: 'M100.5 63.5 98.8 63.7 96.0 63.6 92.5 62.7 90.5 61.7 89.0 60.6 87.1 59.0 85.2 56.8 84.5 55.2 83.5 54.4 83.0 54.3 53.8 54.4 53.2 54.6 53.0 54.8 50.7 58.2 49.5 59.5 46.8 61.5 44.5 62.7 41.2 63.5 38.5 63.7 36.3 63.5 33.0 62.6 31.0 61.6 28.2 59.5 26.2 57.2 24.5 54.6 23.8 54.3 20.5 53.9 19.5 53.6 18.0 52.7 16.6 51.5 15.9 50.8 15.0 49.3 14.2 47.2 13.9 45.8 13.9 30.8 14.2 28.2 15.0 24.9 16.1 22.2 17.2 20.2 23.1 11.5 25.0 9.2 27.5 7.0 28.2 6.7 29.2 6.0 31.9 5.0 36.5 4.4 71.5 4.5 76.0 5.0 79.0 6.2 80.7 7.2 82.8 8.9 99.0 22.9 101.2 23.6 106.5 24.1 112.2 25.0 115.5 26.2 117.2 27.1 118.8 28.2 120.8 29.9 122.8 32.2 123.6 33.5 124.0 34.5 124.8 35.7 125.8 38.5 126.2 42.5 126.3 53.0 126.2 53.5 125.8 54.0 125.0 54.3 114.0 54.3 113.2 54.4 112.2 55.0 111.5 56.2 110.5 57.7 108.8 59.6 107.5 60.6 106.0 61.6 103.8 62.7 100.5 63.5ZM119.6 48.0 120.0 47.5 120.1 47.0 120.1 43.5 119.9 40.8 119.6 39.5 118.7 37.2 117.8 35.8 116.6 34.5 115.2 33.2 113.5 32.1 110.9 31.0 104.0 30.0 97.5 29.3 49.0 29.3 47.8 29.2 45.2 28.6 43.5 27.6 42.2 26.5 41.0 24.9 40.1 23.0 39.9 22.2 39.7 19.8 40.0 17.5 41.1 14.8 42.7 11.8 42.7 11.0 42.2 10.7 37.2 10.6 35.2 10.7 33.5 10.9 31.2 12.0 30.0 12.9 28.0 15.2 22.2 24.0 21.0 26.5 20.2 29.5 20.0 32.2 20.0 45.2 20.2 46.0 20.7 46.8 21.3 47.5 22.0 47.9 22.8 47.9 23.2 47.5 24.2 42.8 25.2 40.5 26.2 39.0 27.0 38.0 28.0 37.0 30.2 35.1 32.0 34.1 35.0 33.0 38.8 32.6 42.7 33.0 45.8 34.1 47.5 35.1 48.8 36.1 50.7 38.0 51.7 39.2 52.6 40.8 53.7 43.2 54.4 47.2 54.7 47.8 55.2 48.1 79.2 48.1 81.8 48.0 82.5 47.8 82.8 47.2 83.1 44.2 84.1 41.5 85.1 39.8 86.2 38.2 88.2 36.1 89.5 35.2 90.5 34.7 91.2 34.2 93.8 33.1 96.2 32.8 98.2 32.7 101.5 32.9 102.8 33.2 105.2 34.2 106.8 35.1 108.5 36.4 110.5 38.5 111.7 40.2 112.6 42.0 113.6 45.2 113.8 47.2 114.0 47.8 114.2 48.0 114.8 48.1 119.0 48.1 119.6 48.0ZM59.5 23.0 59.8 22.8 60.0 22.2 59.7 19.8 59.1 17.0 58.6 13.2 58.0 11.1 57.5 10.7 57.0 10.6 51.0 10.6 50.2 10.8 49.8 11.2 49.1 12.5 48.6 13.8 48.1 14.5 46.0 18.8 45.8 20.2 45.9 21.0 46.2 21.5 47.2 22.7 48.8 23.1 59.0 23.1 59.5 23.0ZM88.5 23.0 88.8 22.5 88.6 22.0 78.2 13.2 76.8 12.0 75.0 11.2 74.2 10.9 72.2 10.7 65.8 10.6 65.0 10.8 64.6 11.2 64.6 11.8 65.0 14.8 65.7 18.2 66.2 22.0 66.4 22.5 66.8 22.8 68.0 23.1 87.8 23.1 88.5 23.0ZM39.7 57.5 42.2 56.9 43.0 56.6 44.5 55.7 45.8 54.5 46.6 53.5 47.6 51.5 47.9 50.5 48.2 48.2 47.9 45.8 47.7 44.8 46.7 43.0 45.5 41.5 43.8 40.1 41.0 38.9 38.8 38.8 37.0 38.9 36.0 39.1 34.0 40.0 32.2 41.4 31.0 43.0 30.1 44.5 29.9 45.2 29.5 48.2 29.7 49.8 30.0 51.5 31.0 53.3 32.0 54.6 33.2 55.7 35.2 56.8 38.0 57.5 39.7 57.5ZM99.2 57.5 102.0 56.8 102.5 56.6 104.0 55.5 105.7 53.8 106.7 52.2 107.5 49.8 107.7 48.5 107.6 47.0 106.8 44.2 106.6 43.8 105.6 42.2 104.7 41.2 103.2 40.1 101.2 39.2 100.5 39.0 98.5 38.8 96.2 38.9 95.2 39.2 93.2 40.1 91.2 41.8 90.1 43.2 89.2 45.5 89.0 46.2 88.8 47.8 89.0 50.2 90.1 53.0 91.2 54.4 92.5 55.6 94.5 56.8 97.2 57.5 99.2 57.5Z',
      estate: 'M113.2 63.5 110.2 63.7 108.2 63.5 105.2 62.7 103.0 61.6 101.5 60.7 100.2 59.6 98.2 57.4 96.5 54.8 95.5 54.3 51.0 54.3 50.5 54.3 50.0 54.7 48.5 57.0 46.4 59.5 43.5 61.6 41.2 62.7 38.2 63.5 36.2 63.7 34.0 63.7 30.0 62.7 28.0 61.7 26.3 60.5 24.1 58.5 23.1 57.2 21.8 55.0 21.2 54.5 19.5 54.3 13.2 54.3 10.2 53.8 9.3 53.5 7.5 52.6 6.0 51.5 4.2 49.8 3.2 48.4 2.0 45.9 1.4 42.2 1.5 25.8 2.1 23.5 2.6 22.2 3.1 20.5 3.6 19.2 4.1 17.5 4.6 16.2 5.1 14.5 5.6 13.2 6.1 11.8 7.1 10.0 8.2 8.5 9.8 7.2 11.0 6.2 13.5 5.0 16.8 4.5 70.0 4.4 73.5 4.6 75.8 4.9 77.0 5.2 78.2 5.8 79.5 6.1 80.5 6.7 81.8 7.2 105.5 21.7 108.2 22.1 111.8 22.8 115.0 23.1 118.2 23.7 122.5 24.2 126.2 25.1 128.5 26.1 130.2 27.1 131.8 28.2 134.5 30.9 135.5 32.2 136.6 34.0 137.7 36.2 138.5 39.3 138.8 41.2 138.8 53.0 138.7 53.8 138.5 54.1 138.0 54.3 125.5 54.4 124.8 55.0 122.5 58.3 120.0 60.6 118.5 61.6 116.7 62.5 113.2 63.5ZM14.4 23.0 14.9 22.5 15.6 20.8 16.2 18.8 16.8 17.4 17.1 16.0 17.6 14.8 18.2 12.8 18.7 11.8 18.7 11.2 18.2 10.7 16.8 10.7 15.0 11.0 13.2 12.2 12.2 13.4 11.1 16.0 9.7 20.5 9.0 22.0 9.1 22.8 9.8 23.1 13.8 23.1 14.4 23.0ZM38.4 23.0 38.8 22.5 38.9 21.8 38.9 11.8 38.8 11.2 38.5 10.8 38.0 10.6 26.5 10.6 25.8 10.8 25.2 11.2 24.0 14.5 23.6 16.2 23.0 17.5 22.6 19.2 22.0 20.6 21.6 22.2 21.8 22.8 22.2 23.0 23.0 23.1 37.8 23.1 38.4 23.0ZM61.7 23.0 62.2 22.8 62.4 22.2 61.7 20.0 61.1 18.5 60.7 17.0 60.1 15.5 59.6 13.8 59.1 12.8 58.8 11.3 58.5 11.0 58.0 10.7 57.0 10.6 46.8 10.6 45.8 10.7 45.2 11.0 45.0 11.8 45.0 22.0 45.2 22.8 45.8 23.0 46.8 23.1 60.5 23.1 61.7 23.0ZM94.3 23.0 94.6 22.8 94.7 22.5 94.3 22.0 90.2 19.7 89.5 19.1 88.5 18.6 84.5 16.0 77.7 12.0 74.8 11.0 72.0 10.7 66.5 10.7 65.8 10.8 65.3 11.2 66.1 14.0 66.6 15.2 67.0 17.0 67.6 18.2 68.1 20.0 69.0 22.5 69.5 23.0 70.8 23.1 87.5 23.1 93.5 23.1 94.3 23.0ZM132.0 48.0 132.5 47.7 132.7 47.0 132.7 41.8 131.8 38.1 130.6 36.0 128.8 33.8 126.5 32.0 124.2 31.0 120.0 30.1 113.5 29.3 8.8 29.3 8.2 29.4 8.0 29.6 7.6 30.5 7.6 41.8 7.9 44.0 8.9 45.8 9.8 46.6 11.2 47.6 12.5 48.0 14.2 48.1 19.0 48.1 19.8 47.9 20.1 47.2 20.2 45.9 21.1 42.5 22.2 40.3 23.2 38.8 24.6 37.2 27.0 35.2 29.0 34.0 31.5 33.1 35.8 32.6 39.6 33.0 42.5 34.1 44.5 35.2 46.8 37.1 48.6 39.2 49.6 41.0 50.7 43.8 51.2 47.2 51.6 47.8 52.2 48.1 94.2 48.1 94.8 47.9 95.0 47.5 95.2 46.0 96.0 42.9 97.1 40.5 98.1 39.0 100.0 36.8 102.0 35.2 103.6 34.2 106.2 33.1 107.8 32.9 110.8 32.6 115.0 33.1 117.5 34.1 119.5 35.2 120.8 36.2 122.6 38.0 123.6 39.2 124.6 41.0 125.7 43.8 126.2 47.0 126.5 47.7 127.0 48.0 128.0 48.1 131.2 48.1 132.0 48.0ZM36.6 57.5 39.8 56.7 41.6 55.5 42.7 54.5 43.7 53.2 44.6 51.2 44.8 50.5 45.0 48.2 44.8 45.8 44.5 44.8 43.6 43.0 42.1 41.2 40.5 40.0 38.5 39.1 37.8 38.9 35.5 38.8 33.5 38.9 30.8 40.1 29.3 41.2 28.2 42.5 26.9 44.8 26.4 47.0 26.3 48.2 26.4 49.2 27.1 52.0 28.2 53.8 30.0 55.6 31.5 56.6 32.2 56.9 34.8 57.5 36.6 57.5ZM111.7 57.5 114.5 56.8 116.2 55.7 117.7 54.5 118.6 53.2 119.6 51.2 119.9 50.5 120.0 48.0 119.8 45.5 118.6 43.0 117.0 41.2 115.5 40.0 113.5 39.1 112.8 38.9 110.8 38.8 108.5 38.9 106.0 40.0 104.3 41.2 103.1 42.5 101.9 44.8 101.4 47.2 101.4 49.0 102.1 52.0 103.2 53.8 105.0 55.6 106.5 56.6 107.2 56.9 109.8 57.5 111.7 57.5Z',
      sedan: 'M113.2 63.5 110.2 63.7 108.2 63.5 105.2 62.7 103.0 61.6 101.2 60.5 99.1 58.5 98.1 57.2 96.5 54.7 95.8 54.4 94.8 54.3 50.8 54.3 50.0 54.7 48.5 57.0 46.4 59.5 43.7 61.5 41.2 62.7 39.5 63.1 38.0 63.6 35.5 63.7 33.2 63.5 30.0 62.6 28.0 61.7 25.2 59.7 23.2 57.5 21.5 54.7 21.0 54.5 19.8 54.3 15.5 54.2 12.8 53.8 12.0 53.6 9.8 52.6 8.0 51.5 6.0 49.8 4.2 47.8 3.1 46.0 2.2 43.8 1.5 40.0 1.4 21.5 2.0 20.8 3.1 20.2 5.8 19.7 8.0 19.0 9.8 18.7 11.8 18.1 13.8 17.7 16.0 16.8 28.2 7.1 30.0 6.0 33.0 4.9 37.5 4.4 73.5 4.5 78.5 5.0 81.8 6.1 85.5 8.2 105.0 22.8 106.5 23.3 109.2 23.7 114.2 24.1 118.5 24.7 123.0 25.0 127.0 26.1 129.2 27.2 130.8 28.1 132.2 29.2 134.5 31.6 135.6 33.0 136.6 34.8 137.8 37.2 138.5 40.2 138.8 41.7 138.8 53.0 138.8 53.6 138.5 54.1 138.2 54.3 137.8 54.3 125.5 54.3 125.0 54.7 124.2 55.7 123.7 56.8 122.5 58.3 121.4 59.5 120.0 60.6 118.5 61.6 116.5 62.6 113.2 63.5ZM40.6 23.0 41.2 22.5 41.2 22.0 40.7 18.2 40.0 14.8 39.7 11.8 39.2 11.0 38.2 10.7 37.0 10.6 34.5 10.9 33.8 11.1 32.0 12.0 23.0 19.1 22.5 19.8 22.3 20.2 22.6 20.8 24.2 21.7 26.8 22.6 27.8 22.8 30.8 23.1 39.8 23.1 40.6 23.0ZM62.5 23.0 62.9 22.8 63.1 22.2 62.8 19.2 62.0 15.8 61.5 11.8 61.0 11.0 60.5 10.7 60.0 10.6 47.0 10.6 46.5 10.7 46.0 11.0 45.8 11.5 45.9 12.5 46.2 14.5 46.6 16.2 47.1 20.2 47.6 22.2 48.0 22.9 48.8 23.1 61.8 23.1 62.5 23.0ZM93.7 23.0 94.0 22.8 94.0 22.5 93.7 22.0 90.2 19.5 83.0 14.0 80.0 12.1 77.2 11.1 74.8 10.7 68.8 10.6 68.2 10.8 67.8 11.2 67.7 11.8 68.0 14.2 68.6 17.0 69.1 20.8 69.6 22.5 70.2 23.0 92.8 23.1 93.7 23.0ZM132.0 48.0 132.5 47.7 132.7 47.0 132.6 42.0 131.8 38.8 130.8 36.9 129.6 35.2 127.2 33.2 125.2 32.0 122.0 31.1 116.5 30.6 111.5 30.0 103.5 29.3 38.2 29.3 30.0 29.2 25.8 28.7 22.5 27.6 19.0 25.8 16.8 24.0 15.5 23.6 13.4 24.0 11.5 24.6 8.8 25.1 8.0 25.6 7.6 26.5 7.6 37.5 7.7 39.8 8.0 41.8 9.0 43.8 10.5 45.5 12.0 46.8 13.8 47.6 14.5 47.8 17.2 48.1 19.0 48.1 19.8 47.9 20.1 47.2 20.3 45.8 21.2 42.3 22.2 40.3 23.1 39.0 24.8 37.1 27.0 35.2 28.8 34.1 31.9 33.0 35.5 32.6 39.5 33.0 42.3 34.0 44.5 35.2 46.6 37.0 48.5 39.2 49.6 41.0 50.7 43.8 51.2 47.2 51.6 47.8 52.2 48.1 94.2 48.1 94.8 47.8 95.0 47.5 95.2 46.0 96.0 43.0 97.1 40.5 98.1 39.0 99.8 37.0 102.0 35.2 104.0 34.0 106.8 33.0 110.8 32.7 112.8 32.8 115.0 33.1 117.8 34.2 119.5 35.2 120.8 36.2 122.5 38.0 123.5 39.2 124.6 41.0 125.6 43.5 126.2 47.0 126.5 47.7 127.0 48.0 127.8 48.1 132.0 48.0ZM36.4 57.5 37.5 57.3 39.8 56.6 41.5 55.6 42.7 54.5 43.5 53.4 44.6 51.2 44.8 50.5 45.0 48.2 44.9 46.0 44.6 45.0 43.6 43.0 42.8 41.9 40.8 40.2 38.8 39.2 37.8 38.9 35.5 38.8 33.5 38.9 32.8 39.1 30.8 40.1 29.3 41.2 28.2 42.5 26.9 44.8 26.4 47.2 26.4 49.0 27.1 52.0 28.0 53.5 30.0 55.6 32.2 56.9 34.8 57.5 36.4 57.5ZM111.5 57.5 114.8 56.7 116.5 55.6 117.5 54.7 118.6 53.2 119.6 51.2 119.8 50.5 120.0 48.0 119.9 46.0 119.6 45.0 118.6 43.0 117.5 41.6 115.5 40.0 113.5 39.1 112.8 38.9 110.5 38.8 108.5 38.9 107.8 39.2 105.8 40.1 104.3 41.2 103.0 42.8 102.1 44.2 101.9 44.8 101.5 46.8 101.3 48.2 101.4 49.0 102.1 52.0 103.0 53.5 104.1 54.8 105.0 55.6 107.2 56.9 110.0 57.5 111.5 57.5Z',
      coupe: 'M113.2 63.5 110.5 63.7 109.0 63.6 104.8 62.5 103.0 61.6 101.3 60.5 99.1 58.5 98.1 57.2 96.5 54.7 95.8 54.4 95.0 54.3 50.8 54.3 50.0 54.7 48.5 57.0 46.4 59.5 43.5 61.6 41.5 62.6 38.2 63.5 36.2 63.7 33.5 63.6 30.2 62.7 28.0 61.7 26.3 60.5 25.2 59.6 23.2 57.5 21.8 55.0 21.2 54.5 20.5 54.3 18.5 54.2 15.8 53.8 13.2 52.7 11.2 51.5 10.2 50.7 8.2 48.8 7.2 47.5 6.8 46.5 6.1 45.5 5.7 44.2 5.1 43.0 4.7 41.2 4.2 39.8 3.7 37.5 3.1 36.0 1.7 30.5 1.1 29.0 1.0 28.2 1.3 27.8 2.2 27.0 3.2 26.6 9.0 23.1 13.2 20.7 14.0 20.2 27.0 12.7 29.5 11.2 30.5 10.7 31.2 10.1 32.2 9.7 33.2 9.0 37.0 7.0 39.0 6.1 41.8 5.2 44.0 4.9 49.0 4.4 61.2 4.4 67.7 5.0 72.5 6.1 77.8 8.1 81.7 10.2 84.5 12.1 98.5 22.6 99.2 23.0 100.8 23.4 104.5 23.7 111.5 24.1 116.5 24.6 123.7 25.0 125.7 25.2 128.8 26.1 131.0 27.2 132.5 28.2 133.8 29.2 135.7 31.5 136.7 33.0 137.8 35.2 138.5 38.2 138.7 40.8 138.6 43.0 137.7 46.2 137.0 47.8 136.6 49.2 136.0 50.5 135.6 52.2 134.8 53.8 134.5 54.1 134.0 54.3 125.5 54.4 124.8 55.0 122.5 58.3 120.0 60.6 118.5 61.6 116.7 62.5 113.2 63.5ZM87.5 23.0 87.8 22.8 87.8 22.5 87.5 22.0 79.5 16.1 76.0 14.1 73.5 13.0 72.2 12.7 70.8 12.0 68.5 11.6 66.5 11.0 61.5 10.7 48.8 10.6 47.8 10.9 47.5 11.2 48.0 12.8 48.6 13.8 49.0 14.8 49.6 15.8 52.0 20.8 53.0 22.6 53.5 23.0 54.8 23.1 79.2 23.1 86.8 23.1 87.5 23.0ZM45.5 23.0 45.9 22.5 45.7 21.8 44.2 19.0 43.7 17.8 42.1 14.8 41.6 13.5 40.5 12.3 40.2 12.3 38.7 13.0 35.0 15.1 33.0 16.2 32.2 16.9 32.0 17.2 32.0 17.6 32.2 18.0 34.0 19.8 35.2 20.8 37.0 21.8 39.0 22.6 40.0 22.9 42.8 23.1 45.0 23.1 45.5 23.0ZM130.0 48.0 130.5 47.7 130.8 47.2 131.1 46.0 131.8 44.5 132.5 41.5 132.5 39.5 131.7 36.8 130.6 35.0 129.8 34.0 128.5 32.9 126.8 31.9 123.2 31.1 115.8 30.7 109.2 30.1 97.0 29.3 44.2 29.3 41.5 29.2 37.8 28.6 35.2 27.8 33.0 26.6 31.3 25.5 30.1 24.5 28.0 22.5 26.8 20.9 26.2 20.6 24.8 21.0 18.8 24.7 16.2 26.0 15.5 26.6 12.8 28.0 10.2 29.6 9.2 30.1 8.4 31.0 8.3 31.5 8.8 33.0 9.1 34.5 9.6 36.0 10.1 38.0 10.6 39.5 11.0 41.2 12.0 43.5 13.0 44.8 15.0 46.6 17.0 47.7 18.0 47.9 19.2 48.0 19.8 47.8 20.0 47.6 21.0 42.9 22.1 40.5 24.0 37.9 26.0 36.0 28.8 34.2 31.2 33.1 34.0 32.7 36.2 32.6 39.7 33.0 42.5 34.1 44.5 35.2 46.8 37.1 48.6 39.2 49.6 41.0 50.7 43.8 51.2 47.2 51.6 47.8 52.2 48.1 94.2 48.1 94.8 47.9 95.0 47.5 95.2 46.0 96.0 42.9 97.1 40.5 98.1 39.0 99.2 37.6 100.6 36.2 102.2 35.0 103.8 34.2 106.2 33.2 108.2 32.8 111.0 32.6 114.2 32.9 115.2 33.2 117.8 34.2 120.5 36.0 122.8 38.2 123.6 39.2 124.6 41.0 125.7 43.8 126.2 47.0 126.3 47.5 126.8 47.9 127.5 48.1 130.0 48.0ZM36.6 57.5 39.8 56.7 41.6 55.5 42.7 54.5 43.7 53.2 44.6 51.2 44.8 50.5 45.0 48.2 44.8 45.8 44.5 44.8 43.6 43.0 42.1 41.2 40.5 40.0 38.5 39.1 37.8 38.9 35.5 38.8 33.5 38.9 30.8 40.1 29.3 41.2 28.2 42.5 26.9 44.8 26.4 47.0 26.3 48.2 26.4 49.2 27.1 52.0 28.2 53.8 30.0 55.6 31.5 56.6 32.2 56.9 34.8 57.5 36.6 57.5ZM111.7 57.5 114.5 56.8 116.2 55.7 117.7 54.5 118.6 53.2 119.6 51.2 119.9 50.5 120.0 48.0 119.8 45.5 118.6 43.0 117.0 41.2 115.5 40.0 113.5 39.1 112.8 38.9 110.8 38.8 108.5 38.9 106.0 40.0 104.3 41.2 103.1 42.5 101.9 44.8 101.4 47.2 101.4 49.0 102.1 52.0 103.2 53.8 105.0 55.6 106.5 56.6 107.2 56.9 109.8 57.5 111.7 57.5Z',
      van: 'M113.2 63.5 110.2 63.7 108.2 63.5 105.2 62.7 103.0 61.6 101.2 60.5 99.1 58.5 98.1 57.2 96.5 54.7 95.8 54.4 95.0 54.3 50.8 54.3 50.0 54.7 48.5 57.0 46.4 59.5 43.7 61.5 41.2 62.8 39.5 63.1 38.0 63.6 34.5 63.7 33.0 63.5 30.2 62.7 28.2 61.8 26.3 60.5 24.2 58.7 23.2 57.5 22.1 55.8 21.8 55.0 21.2 54.5 19.8 54.2 15.2 53.7 11.5 52.6 10.5 52.0 9.2 51.6 8.5 51.1 7.2 50.5 2.7 47.5 1.8 46.8 1.4 46.2 1.4 23.2 2.1 20.0 2.8 18.3 3.2 16.2 3.8 14.7 4.1 13.0 4.7 11.5 5.1 9.5 6.1 7.0 7.1 5.2 8.1 4.0 9.2 2.7 11.0 1.2 12.5 0.2 14.8 -0.9 17.8 -1.7 19.2 -1.8 85.2 -1.9 87.5 -1.7 91.2 -1.0 94.5 0.2 96.2 1.2 99.0 3.1 110.2 12.5 113.0 14.6 114.2 15.2 115.2 15.8 116.2 16.1 117.2 16.8 118.2 17.1 123.2 19.8 124.2 20.1 125.2 20.8 128.2 22.1 131.5 24.2 133.5 26.0 134.6 27.2 136.6 30.2 137.7 32.5 138.5 35.8 138.8 37.8 138.8 53.0 138.8 53.6 138.5 54.1 138.2 54.3 137.8 54.3 125.5 54.3 125.0 54.7 124.2 55.7 123.7 56.8 122.5 58.3 121.4 59.5 120.0 60.6 118.5 61.6 116.5 62.6 113.2 63.5ZM17.0 20.0 17.5 19.9 17.9 19.5 18.6 17.5 19.1 15.2 19.6 13.8 20.1 11.5 20.7 10.0 21.2 7.8 21.8 6.2 21.9 5.0 21.6 4.5 21.2 4.3 19.2 4.4 16.5 5.0 14.8 6.1 13.2 7.3 12.0 9.0 11.1 11.0 10.6 13.0 10.1 14.2 9.8 16.0 8.8 19.0 9.0 19.7 9.5 20.0 17.0 20.0ZM44.1 20.0 44.8 19.8 45.1 19.0 45.1 5.8 45.0 5.2 44.8 4.7 44.2 4.3 43.8 4.3 30.0 4.3 29.2 4.4 28.8 4.8 28.1 6.0 27.6 8.2 27.0 9.8 25.6 15.2 25.0 16.8 24.4 19.2 24.7 19.8 26.0 20.0 44.1 20.0ZM71.1 20.0 71.5 19.9 71.9 19.5 72.0 19.0 71.8 18.2 71.1 16.2 70.7 14.2 70.1 12.8 69.7 10.8 69.1 9.2 68.7 7.2 67.9 5.0 67.5 4.5 66.5 4.3 52.8 4.3 52.0 4.5 51.5 4.9 51.2 5.8 51.2 18.8 51.3 19.2 51.5 19.6 52.0 19.9 52.8 20.0 71.1 20.0ZM81.7 20.0 89.8 20.0 94.0 19.7 97.8 18.7 100.4 17.8 101.5 17.2 103.0 16.7 103.8 16.2 104.0 15.5 103.7 15.0 98.2 10.6 95.5 8.1 92.5 6.1 90.2 5.1 85.5 4.3 76.2 4.3 75.2 4.4 74.7 4.8 74.6 5.2 74.6 5.8 75.1 7.8 75.7 9.2 76.0 11.0 76.7 12.8 77.1 14.8 77.7 16.2 78.4 19.0 78.8 19.6 79.2 19.9 81.7 20.0ZM132.0 48.0 132.5 47.7 132.7 47.0 132.6 37.5 131.6 34.0 130.7 32.2 129.8 31.0 127.8 29.1 126.1 28.0 121.2 25.6 118.2 24.0 115.0 22.5 112.2 21.0 110.5 20.5 108.5 21.0 107.2 21.6 106.0 22.0 102.2 23.6 100.8 24.0 99.2 24.7 97.5 25.0 95.2 25.7 90.8 26.1 8.8 26.1 8.0 26.4 7.6 27.2 7.6 41.8 7.8 43.2 8.1 43.8 11.4 45.8 13.6 46.8 17.2 47.8 19.2 48.0 19.8 47.8 20.0 47.5 21.0 43.0 22.1 40.5 23.1 39.0 24.2 37.6 25.8 36.2 27.0 35.2 28.5 34.2 31.0 33.2 32.2 32.9 35.5 32.6 38.8 32.9 40.4 33.2 42.5 34.1 44.2 35.1 46.6 37.0 48.5 39.2 49.6 41.0 50.7 43.8 51.2 47.2 51.6 47.8 52.2 48.1 94.2 48.1 94.8 47.8 95.0 47.5 95.2 46.0 96.0 42.9 97.1 40.5 98.1 39.0 99.9 37.0 102.2 35.0 103.8 34.2 106.0 33.2 107.0 33.0 110.8 32.6 115.0 33.1 116.5 33.8 117.5 34.0 118.5 34.7 119.5 35.2 120.8 36.2 122.5 38.0 123.5 39.2 124.6 41.0 125.6 43.5 126.2 47.0 126.5 47.7 127.0 48.0 127.8 48.1 132.0 48.0ZM36.4 57.5 37.5 57.3 39.8 56.6 41.5 55.6 42.7 54.5 43.5 53.4 44.6 51.2 44.8 50.5 45.0 48.2 44.9 46.0 44.6 45.0 43.6 43.0 42.8 41.9 40.8 40.2 38.8 39.2 37.8 38.9 35.5 38.8 33.5 38.9 32.8 39.1 30.8 40.1 29.3 41.2 28.2 42.5 26.9 44.8 26.4 47.2 26.4 49.0 27.1 52.0 28.0 53.5 30.0 55.6 32.2 56.9 34.8 57.5 36.4 57.5ZM111.5 57.5 114.8 56.7 116.5 55.6 117.5 54.7 118.6 53.2 119.6 51.2 119.8 50.5 120.0 48.0 119.9 46.0 119.6 45.0 118.6 43.0 117.5 41.6 115.5 40.0 113.5 39.1 112.8 38.9 110.5 38.8 108.5 38.9 107.8 39.2 105.8 40.1 104.3 41.2 103.0 42.8 102.1 44.2 101.9 44.8 101.5 46.8 101.3 48.2 101.4 49.0 102.1 52.0 103.0 53.5 104.1 54.8 105.0 55.6 107.2 56.9 110.0 57.5 111.5 57.5Z',
      other: 'M86.5 57.0 56.8 57.2 56.2 57.1 55.8 56.8 55.6 56.0 56.1 53.2 56.7 51.2 57.1 48.8 57.6 47.0 58.1 44.2 58.7 42.0 59.1 39.8 59.7 37.8 60.2 34.8 60.8 32.2 60.9 31.2 60.8 30.8 59.5 30.5 59.3 30.0 61.0 22.5 61.2 22.0 61.8 21.9 62.2 21.9 62.6 22.0 62.8 22.5 62.8 23.2 62.0 26.0 61.3 29.8 61.3 30.2 61.8 30.5 69.0 29.7 72.8 29.0 77.0 28.6 80.2 28.0 83.2 27.8 87.8 26.8 89.5 26.2 91.1 25.8 92.2 25.1 93.5 24.6 95.6 23.2 96.2 23.0 96.8 23.1 99.2 24.7 103.8 25.2 105.2 25.7 107.2 26.1 108.5 26.7 110.0 27.2 110.8 27.7 112.0 28.2 115.3 30.2 116.6 31.2 118.6 33.5 119.7 35.2 120.6 37.2 121.8 41.0 122.5 45.8 122.6 47.5 122.7 54.0 122.4 54.8 122.0 55.0 121.5 55.0 121.0 54.8 120.9 54.5 120.4 50.5 119.6 46.0 119.2 45.0 118.7 43.2 117.8 41.1 116.6 39.2 115.6 38.0 113.5 36.1 111.6 35.0 109.5 34.2 108.5 33.9 105.5 33.5 102.8 33.5 98.9 34.0 96.0 35.1 94.2 36.1 93.2 37.0 91.2 39.2 90.1 41.0 89.1 43.2 88.1 46.8 87.4 53.5 87.4 56.2 87.1 56.8 86.5 57.0ZM46.0 57.5 42.8 57.6 42.3 57.5 42.1 57.2 41.9 56.5 41.7 53.0 40.8 49.3 39.6 47.0 38.3 45.2 37.0 44.0 35.8 43.1 33.8 42.1 30.0 41.2 26.8 41.1 26.4 41.0 26.0 40.5 26.0 40.0 26.0 38.2 26.3 37.0 26.9 36.0 28.0 35.1 31.6 34.2 37.0 33.6 40.5 33.0 43.8 32.7 48.2 32.0 51.2 31.8 54.8 31.1 58.0 30.8 58.8 30.9 58.9 31.5 58.7 32.8 58.0 35.2 57.6 38.0 57.0 39.8 56.7 41.8 56.0 44.4 55.6 46.8 55.1 48.5 54.7 50.8 54.0 53.5 53.5 56.3 53.0 56.9 52.2 57.2 46.0 57.5ZM104.8 63.8 102.0 63.6 98.8 62.7 96.6 61.5 94.2 59.6 93.2 58.4 92.2 56.8 91.1 54.5 90.5 50.5 90.7 48.2 91.1 45.8 92.2 43.3 93.1 42.0 94.2 40.7 96.0 39.1 97.3 38.2 99.8 37.1 102.2 36.7 104.2 36.5 107.2 36.9 108.5 37.2 110.8 38.2 112.2 39.2 113.5 40.3 114.5 41.3 115.6 42.8 116.7 44.8 117.5 47.8 117.7 49.8 117.6 52.2 116.7 55.2 115.7 57.2 114.5 58.9 112.8 60.6 111.5 61.5 109.5 62.7 106.7 63.5 104.8 63.8ZM106.0 57.8 108.5 56.6 109.8 55.5 110.8 54.2 111.6 52.5 111.8 51.5 111.9 49.2 111.6 47.8 110.8 46.0 109.8 44.7 109.0 44.0 107.5 43.0 105.2 42.3 104.2 42.2 103.0 42.3 100.8 43.0 99.1 44.0 98.1 45.0 96.9 47.0 96.3 49.0 96.2 50.2 96.3 51.2 97.0 53.5 98.5 55.6 99.9 56.8 101.5 57.5 102.2 57.8 103.2 57.9 106.0 57.8ZM29.5 63.8 27.8 63.7 27.0 63.6 24.5 62.6 22.9 61.5 21.2 59.8 20.2 58.0 19.4 54.5 19.5 53.2 20.1 50.5 21.0 49.0 22.2 47.5 23.8 46.2 25.8 45.2 28.5 44.8 30.8 44.9 32.0 45.2 34.0 46.1 35.5 47.2 36.6 48.5 37.6 50.2 38.5 53.5 38.4 55.2 37.8 57.8 36.6 59.8 35.0 61.5 33.5 62.6 31.2 63.4 29.5 63.8ZM30.4 59.5 32.2 58.6 33.5 57.3 33.8 56.8 34.3 55.2 34.4 54.2 34.3 53.2 33.9 52.0 33.6 51.2 32.8 50.2 31.0 49.0 29.2 48.8 27.0 49.0 25.2 50.1 24.0 51.8 23.5 54.0 23.6 55.0 23.9 56.5 24.8 57.8 25.5 58.4 27.2 59.4 28.8 59.7 29.8 59.7 30.4 59.5Z'
    };
    var bkVehicles = t.vehicles.map(function (v, i) {
      var on = bk.vehicle === v[0];
      if (on) vehObj = v;
      var bg = on ? '#121008' : '#0E0E0E';
      return { label: v[1], hint: v[2], on: on, pressed: on ? 'true' : 'false',
        icon: ICONS[v[0]] || ICONS.sedan,
        color: on ? accent : '#BDBDBD',
        divider: '0',
        style: 'display: flex; align-items: center; gap: 20px; width: 100%; box-sizing: border-box; text-align: left; font: inherit; color: #F2F2F2; cursor: pointer; border-radius: 12px; padding: 0 20px; min-height: 68px; background: ' + bg + '; ' + (on ? 'border: 1px solid ' + accent + '; box-shadow: inset 0 0 0 1px ' + accent : 'border: 1px solid #2A2A2A'),
        pick: function () { upd({ vehicle: v[0] }); } };
    });
    var interior = bk.pkg !== 'EXTERIOR';
    var chosenCond = [];
    var chosenExtras = [];
    var extrasSum = 0;
    var hasMold = false;
    var interiorOnly = bk.pkg === 'BASIC';
    var shownExtras = t.extras.filter(function (x) { return (interior || !x[4]) && !(interiorOnly && x[5]); });
    var bkExtras = shownExtras.map(function (x, i) {
      var checked = !!ex[x[0]];
      if (checked) {
        (x[5] ? chosenExtras : chosenCond).push(x[1]);
        if (x[3] == null) hasMold = true; else extrasSum += x[3];
      }
      return {
        addOn: !!x[5], name: x[1], desc: x[2], checked: checked,
        price: x[3] == null ? t.onRequest : '+' + x[3] + ' €',
        rowStyle: 'display: flex; align-items: center; gap: 16px; padding: 20px 20px; cursor: pointer; min-height: 44px; border-radius: 12px; ' +
          (checked ? 'background: #121008; border: 1px solid ' + accent + '; box-shadow: inset 0 0 0 1px ' + accent : 'background: #0E0E0E; border: 1px solid #2A2A2A'),
        toggle: function () { var n = Object.assign({}, (self.state.bk || {}).extras || {}); n[x[0]] = !n[x[0]]; upd({ extras: n }); }
      };
    });
    // Zustand (3) und dazubuchbare Extras (4) sind zwei getrennte Schritte; ohne Extras (Basic) rücken die Nummern auf
    var bkConds = bkExtras.filter(function (e) { return !e.addOn; });
    var bkAdds = bkExtras.filter(function (e) { return e.addOn; });
    var hasAdds = bkAdds.length > 0;
    var stepAdd = '4 · ' + t.sAdd;
    var stepDate = (hasAdds ? 5 : 4) + ' · ' + t.s4;
    var stepData = (hasAdds ? 6 : 5) + ' · ' + t.s5;

    function pad(n) { return (n < 10 ? '0' : '') + n; }
    var now = new Date();
    var today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    var isSunday = false, isSaturday = false;
    if (bk.date) { var dd = new Date(bk.date + 'T12:00:00'); if (!isNaN(dd)) { isSunday = dd.getDay() === 0; isSaturday = dd.getDay() === 6; } }
    var slotLabels = isSaturday ? [t.slots[0], t.satSlot] : t.slots;
    var slotIdx = Number(bk.slot || 0);
    if (slotIdx >= slotLabels.length) slotIdx = 0;
    var noonPassed = !isSaturday && bk.date === today && now.getHours() >= 12;
    if (noonPassed && slotIdx === 1) slotIdx = 0;
    var slots = slotLabels.map(function (s, i) {
      var on = i === slotIdx;
      return { v: String(i), label: s, pressed: on ? 'true' : 'false',
        style: 'display: flex; align-items: center; gap: 16px; width: 100%; text-align: left; font: inherit; font-size: 16px; font-weight: 600; color: #F2F2F2; cursor: pointer; border-radius: 10px; padding: 16px 20px; min-height: 52px; ' +
          (on ? 'background: #121008; border: 1px solid ' + accent + '; box-shadow: inset 0 0 0 1px ' + accent : 'background: #0E0E0E; border: 1px solid #2A2A2A'),
        dot: 'flex-shrink: 0; width: 18px; height: 18px; border-radius: 50%; box-sizing: border-box; ' + (on ? 'border: 5px solid ' + accent : 'border: 2px solid #5A5A5A'),
        pick: function () { upd({ slot: String(i) }); } };
    }).filter(function (x, i) { return !(noonPassed && i === 1); });

    // inline calendar (Monday first, past days and Sundays disabled)
    var CAL_MAX = 5;
    var calOff = Math.max(0, Math.min(CAL_MAX, this.state.calOff || 0));
    var locale = lang === 'de' ? 'de-DE' : 'en-GB';
    var calFirst = new Date(now.getFullYear(), now.getMonth() + calOff, 1);
    var calTitle = calFirst.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
    var todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var lead = (calFirst.getDay() + 6) % 7;
    var daysIn = new Date(calFirst.getFullYear(), calFirst.getMonth() + 1, 0).getDate();
    var calDays = [];
    for (var li = 0; li < lead; li++) calDays.push({ blank: true, notBlank: false });
    var dayBase = 'display: flex; align-items: center; justify-content: center; min-height: 44px; min-width: 0; padding: 0; border-radius: 8px; font-family: Inter, sans-serif; font-size: 15px; font-weight: 600; ';
    for (var dn = 1; dn <= daysIn; dn++) {
      (function (dn) {
        var dt = new Date(calFirst.getFullYear(), calFirst.getMonth(), dn);
        var iso = dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dn);
        var shut = iso === today && now.getHours() * 60 + now.getMinutes() >= (dt.getDay() === 6 ? 14 * 60 : 16 * 60 + 30);
        var dis = dt < todayMid || dt.getDay() === 0 || shut;
        var sel = bk.date === iso;
        var isToday = iso === today;
        var st = dayBase + (dis
          ? 'background: transparent; border: 1px solid transparent; color: #5C5C5C; cursor: default; text-decoration: ' + (dt.getDay() === 0 && !(dt < todayMid) ? 'line-through' : 'none')
          : sel
            ? 'background: ' + accent + '; border: 1px solid ' + accent + '; color: #0A0A0A; cursor: pointer; font-weight: 600'
            : 'background: #161616; border: 1px solid ' + (isToday ? accent : '#2A2A2A') + '; color: #F2F2F2; cursor: pointer');
        calDays.push({ blank: false, notBlank: true, label: String(dn), dis: dis, pressed: sel ? 'true' : 'false',
          aria: dt.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
          style: st,
          pick: function () { if (dis) return; upd({ date: sel ? '' : iso }); } });
      })(dn);
    }
    var navBase = 'display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border-radius: 8px; border: 1px solid #2A2A2A; background: #161616; ';
    var calPrevDis = calOff <= 0, calNextDis = calOff >= CAL_MAX;
    var dateText = bk.date ? (function () { var p = bk.date.split('-'); return p[2] + '.' + p[1] + '.' + p[0]; })() + ', ' + slotLabels[slotIdx] : (slotIdx ? slotLabels[slotIdx] : t.kFlex);

    var total = (bk.pkg ? pkgPrice[bk.pkg] : 0) + (vehObj ? vehObj[3] : 0) + extrasSum;
    var totalText = bk.pkg ? (total + ' €') : '–';
    var totalNum = bk.pkg ? String(total) : '–';
    var carText = vehObj ? vehObj[1] + (bk.model ? ', ' + bk.model : '') : t.kOpen;
    var condText = chosenCond.length ? chosenCond.join(', ') : t.kCondNone;
    var extrasText = chosenExtras.length ? chosenExtras.join(', ') : t.kNone;
    var sumLines = [
      { k: t.kPkg, v: bk.pkg ? bk.pkg + ' (' + pkgPrice[bk.pkg] + ' €)' : t.kOpen },
      { k: t.kCar, v: carText },
      { k: t.kCond, v: condText },
      { k: t.kExtras, v: extrasText },
      { k: t.kDate, v: dateText }
    ];

    var missing = [];
    if (!bk.pkg) missing.push(t.mPkg);
    if (!bk.vehicle) missing.push(t.mVeh);
    if (!(bk.name || '').trim()) missing.push(t.mName);
    if ((bk.phone || '').replace(/\D/g, '').length < 6) missing.push(t.mPhone);
    if (isSunday) missing.push(t.mSun);
    var bkValid = missing.length === 0;

    var msg = [
      t.msgHi, '',
      t.kPkg + ': ' + (bk.pkg || '') + ' (' + (pkgPrice[bk.pkg] || '') + ' €)',
      t.kCar + ': ' + carText,
      t.kCond + ': ' + condText,
      t.kExtras + ': ' + extrasText,
      t.kDate + ': ' + dateText,
      t.msgPrice + ': ' + totalText + (hasMold ? ' ' + t.moldHint : ''),
      '',
      t.msgName + ': ' + (bk.name || '').trim(),
      t.msgPhone + ': ' + (bk.phone || '').trim()
    ];
    if ((bk.notes || '').trim()) msg.push(t.msgNotes + ': ' + bk.notes.trim());
    var msgText = msg.join('\n');
    var waHref = 'https://wa.me/491783660044?text=' + encodeURIComponent(msgText);
    var mailHref = 'mailto:dariuscherascu7@gmail.com?subject=' + encodeURIComponent(t.mailSubject + ': ' + (bk.pkg || '') + ', ' + (bk.name || '').trim()) + '&body=' + encodeURIComponent(msgText);

    var inputStyle = 'background: #0E0E0E; border: 1px solid #3A3A3A; color: #F2F2F2; border-radius: 8px; min-height: 50px; padding: 0 16px; font-family: Inter, sans-serif; font-size: 16px; font-weight: 400; box-sizing: border-box; width: 100%; color-scheme: dark';
    var textareaStyle = 'background: #0E0E0E; border: 1px solid #3A3A3A; color: #F2F2F2; border-radius: 8px; padding: 12px 16px; font-family: Inter, sans-serif; font-size: 16px; font-weight: 400; box-sizing: border-box; width: 100%; resize: vertical; color-scheme: dark';

    var addons = t.addons.map(function (a, i) {
      var last = i === t.addons.length - 1;
      return {
        name: a[0], desc: a[1], price: t.from + ' ' + a[2] + ' €',
        rowStyle: 'display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 24px 28px; ' +
          (last ? '' : 'border-bottom: 1px solid #2A2A2A; ') + (i % 2 === 0 ? 'background: #0E0E0E' : 'background: transparent')
      };
    });


    var shots = [
      [t.rearTitle, '/img/rear2-before.webp', '/img/rear2-after.webp'],
      [t.frontTitle, '/img/driver-before.webp', '/img/driver-after.webp'],
      [t.passTitle, '/img/pass2-before.webp', '/img/pass2-after.webp'],
      [t.trunkTitle, '/img/trunk-before.webp', '/img/trunk-after.webp']
    ];
    var posArr = this.state.pos || [50, 50, 50, 50];
    function setPos(i, v) {
      var next = (self.state.pos || [50, 50, 50, 50]).slice();
      next[i] = Math.max(0, Math.min(100, v));
      self.setState({ pos: next });
    }
    function fromEvent(e) {
      var r = e.currentTarget.parentElement.parentElement.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width) * 100;
    }
    var gallery = shots.map(function (g, i) {
      var pos = posArr[i];
      return {
        title: g[0], before: g[1], after: g[2], pos: Math.round(pos),
        afterStyle: 'position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; clip-path: inset(0 0 0 ' + pos + '%)',
        lineStyle: 'position: absolute; top: 0; bottom: 0; left: ' + pos + '%; width: 2px; margin-left: -1px; background: ' + accent + '; pointer-events: none',
        down: function (e) { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {} self._drag = i; },
        move: function (e) {
          if (self._drag !== i) return;
          var v = Math.max(0, Math.min(100, fromEvent(e))), line = e.currentTarget.parentElement, after = line.parentElement.querySelectorAll('img')[1];
          line.style.left = v + '%'; if (after) after.style.clipPath = 'inset(0 0 0 ' + v + '%)';
          self._dragPos = v;
        },
        up: function () { var v = self._dragPos; self._drag = -1; self._dragPos = null; if (v != null) setPos(i, v); },
        key: function (e) { setPos(i, Number(e.target.value)); }
      };
    });
    var DETAIL_IMGS = ['/img/detail-01.webp', '/img/detail-02.webp', '/img/detail-03.webp', '/img/detail-04.webp', '/img/detail-05.webp', '/img/detail-06.webp', '/img/detail-07.webp', '/img/detail-08.webp', '/img/detail-09.webp', '/img/detail-10.webp', '/img/detail-11.webp', '/img/detail-12.webp', '/img/detail-13.webp', '/img/detail-14.webp'];
    var lbI = this.state.lb, nD = DETAIL_IMGS.length;
    this._imgs = DETAIL_IMGS;
    var details = DETAIL_IMGS.map(function (src, i) { return { src: src, thumb: src.replace(/(detail-\d+)\.webp$/, '$1-s.webp'), label: t.dtLabels[i], open: function () { self.setState({ lb: i }); } }; });
    var lbVals = {
      lbOpen: lbI >= 0, lbSrc: lbI >= 0 ? DETAIL_IMGS[lbI] : '', lbLabel: lbI >= 0 ? t.dtLabels[lbI] : '', lbCount: (lbI + 1) + ' / ' + nD,
      lbClose: function () { if (self._swiped) { self._swiped = false; return; } self.setState({ lb: -1 }); },
      lbDown: function (e) { self._lbX = e.clientX; self._swiped = false; },
      lbUp: function (e) { var d = e.clientX - (self._lbX == null ? e.clientX : self._lbX); self._lbX = null; if (Math.abs(d) > 45) { self._swiped = true; setTimeout(function () { self._swiped = false; }, 60); self.lbStep(d < 0 ? 1 : -1); } },
      lbPrev: function () { self.lbStep(-1); },
      lbNext: function () { self.lbStep(1); }
    };
    var steps = t.steps.map(function (s, i) { return { num: String(i + 1), title: s[0], text: s[1] }; });

    var langBtn = 'border: 0; font-family: Inter, sans-serif; font-size: 14px; font-weight: 600; min-width: 48px; min-height: 44px; padding: 0 12px; cursor: pointer; ';
    var on = langBtn + 'background: ' + accent + '; color: #0A0A0A';
    var off = langBtn + 'background: transparent; color: #BDBDBD';

    return {
      details: details, lbOpen: lbVals.lbOpen, lbSrc: lbVals.lbSrc, lbLabel: lbVals.lbLabel, lbCount: lbVals.lbCount, lbClose: lbVals.lbClose, lbDown: lbVals.lbDown, lbUp: lbVals.lbUp, lbPrev: lbVals.lbPrev, lbNext: lbVals.lbNext,
      accent: accent, t: t, gallery: gallery, packages: packages, addons: addons, steps: steps,
      isEn: lang === 'en' ? 'true' : 'false', isDe: lang === 'de' ? 'true' : 'false',
      enStyle: lang === 'en' ? on : off, deStyle: lang === 'de' ? on : off,
      setEn: function () { self.setState({ lang: 'en' }); },
      setDe: function () { self.setState({ lang: 'de' }); },
      legalOpen: !!this.state.legal,
      showImpressum: this.state.legal === 'impressum',
      showDatenschutz: this.state.legal === 'datenschutz',
      legalTitle: this.state.legal === 'datenschutz' ? 'Datenschutzerklärung' : 'Impressum',
      openImpressum: function () { self.setState({ legal: 'impressum' }); },
      openDatenschutz: function () { self.setState({ legal: 'datenschutz' }); },
      closeLegal: function () { self.setState({ legal: null }); },
      bookingOpen: !!this.state.booking,
      pageWrapStyle: (this.state.booking || this.state.legal) ? 'display: none' : 'display: block',
      openBook: function () { openBooking(null); },
      gvHref: 'https://wa.me/491783660044?text=' + encodeURIComponent(t.gvMsg.replace('{amt}', String(this.state.gvAmt || 100))),
      reviewHref: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('CCD Car Detailing, Kaiserstraße 80, 67661 Kaiserslautern'),
      prHref: 'https://wa.me/491783660044?text=' + encodeURIComponent(t.prMsg),
      gvBtnLabel: t.gvBtn + ' · ' + (this.state.gvAmt || 100) + ' €',
      gvAmounts: [50, 100, 150, 200, 300, 500].map(function (v) {
        var on = (self.state.gvAmt || 100) === v;
        return { label: v + ' €', pressed: on ? 'true' : 'false',
          style: 'font: inherit; font-weight: 600; font-size: 16px; min-height: 48px; border-radius: 10px; cursor: pointer; color: ' + (on ? '#F2F2F2' : '#BDBDBD') + '; background: ' + (on ? '#121008' : '#0E0E0E') + '; border: 1px solid ' + (on ? accent : '#2A2A2A') + (on ? '; box-shadow: inset 0 0 0 1px ' + accent : ''),
          pick: function () { self.setState({ gvAmt: v }); } };
      }),
      faqs: t.faqs.map(function (f, i) {
        var open = self.state.faqOpen === i;
        return { q: f[0], a: f[1], open: open, expanded: open ? 'true' : 'false',
          style: 'border: 1px solid ' + (open ? 'rgba(212,175,55,0.55)' : '#2A2A2A') + '; border-radius: 12px; background: ' + (open ? '#121008' : '#0E0E0E') + '; overflow: hidden',
          iconStyle: 'flex-shrink: 0; transition: transform .18s; transform: rotate(' + (open ? '180' : '0') + 'deg)',
          toggle: function () { self.setState({ faqOpen: self.state.faqOpen === i ? -1 : i }); } };
      }),
      closeBooking: function () { self.setState({ booking: false }); },
      bkPkgs: bkPkgs, bkVehicles: bkVehicles, bkConds: bkConds, bkAdds: bkAdds, hasAdds: hasAdds, stepAdd: stepAdd, stepDate: stepDate, stepData: stepData, slots: slots, today: today, isSunday: isSunday,
      calWd: t.wd.map(function (x) { return { n: x }; }), calTitle: calTitle, calDays: calDays, calPrevDis: calPrevDis, calNextDis: calNextDis,
      calPrevStyle: navBase + (calPrevDis ? 'color: #4A4A4A; cursor: default' : 'color: ' + accent + '; cursor: pointer'),
      calNextStyle: navBase + (calNextDis ? 'color: #4A4A4A; cursor: default' : 'color: ' + accent + '; cursor: pointer'),
      calPrev: function () { self.setState({ calOff: Math.max(0, (self.state.calOff || 0) - 1) }); },
      calNext: function () { self.setState({ calOff: Math.min(CAL_MAX, (self.state.calOff || 0) + 1) }); },
      bkv: { model: bk.model || '', date: bk.date || '', slot: String(slotIdx), name: bk.name || '', phone: bk.phone || '', notes: bk.notes || '' },
      setModel: field('model'), setDate: field('date'), setSlot: field('slot'), setName: field('name'), setPhone: field('phone'), setNotes: field('notes'),
      sumLines: sumLines, totalText: totalText, totalNum: totalNum, hasMold: hasMold,
      bkValid: bkValid, bkInvalid: !bkValid,
      showMissing: !!this.state.bkErr && !bkValid,
      missingText: t.missing + missing.join(', '),
      bkSent: !!this.state.bkSent,
      waHref: waHref, mailHref: mailHref,
      mapOn: !!this.state.mapOn, mapOff: !this.state.mapOn,
      dirHref: 'https://www.google.com/maps/dir/?api=1&destination=Kaiserstra%C3%9Fe+80%2C+67661+Kaiserslautern',
      showMap: function () { try { localStorage.setItem('ccd-map', '1'); } catch (e) {} self.setState({ mapOn: true }); },
      markSent: function () { self.setState({ bkSent: true }); },
      showErrors: function () { self.setState({ bkErr: true }); },
      inputStyle: inputStyle, textareaStyle: textareaStyle
    };
  }
}
var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g, WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
function lookup(scope, path) {
  path = path.trim();
  if (path === 'true') return true; if (path === 'false') return false; if (path === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
  var parts = path.split('.'), v = scope;
  for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
  return v;
}
function holeOf(str) { var m = WHOLE.exec(str || ''); return m ? m[1] : str; }
function interp(str, scope) {
  var m = WHOLE.exec(str);
  if (m) return { raw: true, v: lookup(scope, m[1]) };
  return { raw: false, v: str.replace(HOLE, function (_, p) { var v = lookup(scope, p); return v == null ? '' : String(v); }) };
}
function evName(el, attr) {
  var n = attr.slice(2);
  if (n === 'change') {
    var tag = el.localName, type = (el.getAttribute('type') || 'text').toLowerCase();
    if (tag === 'textarea' || (tag === 'input' && ['checkbox', 'radio', 'date', 'file', 'range'].indexOf(type) < 0)) return 'input';
    if (tag === 'input' && type === 'range') return 'input';
  }
  return n;
}
var SVG = 'http://www.w3.org/2000/svg';
function build(src, scope, out) {
  var kids = src.childNodes;
  for (var k = 0; k < kids.length; k++) {
    var n = kids[k];
    if (n.nodeType === 3) {
      var txt = n.nodeValue;
      if (txt.indexOf('{{') >= 0) { var r0 = interp(txt, scope); txt = r0.v == null ? '' : String(r0.v); }
      out.appendChild(document.createTextNode(txt));
      continue;
    }
    if (n.nodeType !== 1) continue;
    var tag = n.localName;
    if (tag === 'sc-for') {
      var list = lookup(scope, holeOf(n.getAttribute('list'))) || [];
      var as = n.getAttribute('as') || 'item';
      for (var i = 0; i < list.length; i++) { var sc = Object.create(scope); sc[as] = list[i]; sc.$index = i; build(n, sc, out); }
      continue;
    }
    if (tag === 'sc-if') { if (lookup(scope, holeOf(n.getAttribute('value')))) build(n, scope, out); continue; }
    var el = n.namespaceURI === SVG ? document.createElementNS(SVG, tag) : document.createElement(tag);
    var h = null, props = {};
    for (var a = 0; a < n.attributes.length; a++) {
      var name = n.attributes[a].name, val = n.attributes[a].value;
      if (name.indexOf('hint-') === 0) continue;
      if (name.slice(0, 2) === 'on') { var rf = interp(val, scope); if (typeof rf.v === 'function') { (h || (h = {}))[evName(n, name)] = rf.v; } continue; }
      if (name === 'data-options') continue;
      var r = interp(val, scope), v = r.v;
      if (name === 'value') { props.value = v == null ? '' : String(v); continue; }
      if (name === 'checked') { props.checked = !!v && v !== 'false'; continue; }
      if (r.raw && (v === false || v == null)) continue;
      el.setAttribute(name, v === true ? '' : String(v));
    }
    el.__h = h; el.__p = props;
    if (n.hasAttribute('data-page') && comp && (comp.state.booking || comp.state.legal) && root.firstChild) { el.__keep = true; out.appendChild(el); continue; }
    var optKey = n.getAttribute('data-options');
    if (optKey) {
      (scope[optKey] || []).forEach(function (o) { var op = document.createElement('option'); op.value = o.v; op.textContent = o.label; el.appendChild(op); });
    } else {
      build(n, scope, el);
    }
    if ('value' in props) el.value = props.value;
    if ('checked' in props) el.checked = props.checked;
    out.appendChild(el);
  }
}
function morph(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.parentNode.replaceChild(b, a); return; }
  if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  var i, at;
  for (i = a.attributes.length - 1; i >= 0; i--) { at = a.attributes[i]; if (at.name !== 'tabindex' && !b.hasAttribute(at.name)) a.removeAttribute(at.name); }
  for (i = 0; i < b.attributes.length; i++) { at = b.attributes[i]; if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value); }
  a.__h = b.__h;
  if (a.hasAttribute('data-map-slot') || a.hasAttribute('data-wash') || b.__keep) return; // keep the loaded map / the hidden page
  morphChildren(a, b);
  var p = b.__p || {};
  if ('value' in p && a.value !== p.value) a.value = p.value;
  if ('checked' in p && a.checked !== p.checked) a.checked = p.checked;
}
function morphChildren(a, b) {
  var ac = Array.prototype.slice.call(a.childNodes), bc = Array.prototype.slice.call(b.childNodes);
  for (var i = 0; i < bc.length; i++) { if (i < ac.length) morph(ac[i], bc[i]); else a.appendChild(bc[i]); }
  for (var j = bc.length; j < ac.length; j++) a.removeChild(ac[j]);
}
// phone back button closes the open view first, and does not leave the site
var pushed = false, opener = null, lastClick = null;
function isOpen() { return !!(comp.state.booking || comp.state.legal || comp.state.lb >= 0); }
function closeAll() { comp.setState({ booking: false, legal: null, lb: -1 }); }
function syncHistory() {
  try {
    if (isOpen() && !pushed) { history.scrollRestoration = 'manual'; history.pushState({ ccd: 1 }, ''); pushed = true; }
    else if (!isOpen() && pushed) { pushed = false; history.back(); }
  } catch (e) {}
}
window.addEventListener('popstate', function () {
  if (pushed) { pushed = false; closeAll(); }
  try { history.scrollRestoration = 'auto'; } catch (e) {}
});
var dlg = null;
function syncFocus() {
  var d = root.querySelector('[role=dialog]');
  if (d && !dlg) { opener = lastClick; d.setAttribute('tabindex', '-1'); d.focus({ preventScroll: true }); }
  else if (!d && dlg && opener && document.contains(opener)) { opener.focus({ preventScroll: true }); }
  dlg = d;
}
function render() {
  var vals = comp.renderVals();
  var fresh = document.createElement('div');
  build(tplEl.content, vals, fresh);
  morphChildren(root, fresh);
  var slot = root.querySelector('[data-map-slot]');
  if (slot && !slot.firstChild) {
    var f = document.createElement('iframe');
    f.src = 'https://maps.google.com/maps?q=Kaiserstra%C3%9Fe%2080%2C%2067661%20Kaiserslautern&z=15&output=embed';
    f.title = 'Map: Kaiserstraße 80, 67661 Kaiserslautern';
    f.loading = 'lazy';
    f.referrerPolicy = 'no-referrer-when-downgrade';
    f.setAttribute('tabindex', '-1');
    f.style.cssText = 'width:100%;height:100%;border:0;display:block;pointer-events:none;filter:invert(90%) hue-rotate(180deg) brightness(0.95) contrast(0.9)';
    slot.appendChild(f);
  }
  if (typeof comp.componentDidUpdate === 'function') { try { comp.componentDidUpdate(); } catch (e) {} }
  var lang = comp.state.lang || comp.props.startLanguage || 'en';
  document.documentElement.lang = lang;
  if (comp.state.lang) { try { localStorage.setItem('ccd-lang', lang); } catch (e) {} }
  syncHistory(); syncFocus(); fabSoon();
}
['click', 'input', 'change', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (type) {
  document.addEventListener(type, function (e) {
    var el = e.target;
    while (el && el !== document) {
      if (el.__h && el.__h[type]) {
        if (type === 'click') lastClick = el;
        el.__h[type]({
          currentTarget: el, target: e.target, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId,
          preventDefault: function () { e.preventDefault(); }, stopPropagation: function () { e.stopPropagation(); }
        });
        return;
      }
      el = el.parentNode;
    }
  }, type.indexOf('pointer') === 0 ? { passive: false } : false);
});
// the WhatsApp button steps aside while it would cover a button, a link or the car's controls
var fabWait = 0;
function fabCheck() {
  fabWait = 0;
  var fab = root && root.querySelector('.ccd-fab'), off = false; if (!fab) return;
  var w = fab.offsetWidth, x = fab.offsetLeft - 8, y = fab.offsetTop - 8, x2 = x + w + 16, y2 = y + w + 16;
  root.querySelectorAll('.ccd-btn, .ccd-card, .w-bar, footer a, footer button').forEach(function (n) { if (off) return; var q = n.getBoundingClientRect(); off = q.width > 0 && q.right > x && q.left < x2 && q.bottom > y && q.top < y2; });
  document.documentElement.classList.toggle('fab-off', off);
}
function fabSoon() { if (!fabWait) fabWait = setTimeout(fabCheck, 80); }
window.addEventListener('scroll', fabSoon, { passive: true }); window.addEventListener('resize', fabSoon);
document.addEventListener('touchstart', function () {}, { passive: true }); // enables :active tap feedback on iOS
document.addEventListener('keydown', function (e) {
  if (!comp) return;
  if (comp.state.lb >= 0 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); comp.lbStep(e.key === 'ArrowRight' ? 1 : -1); return; }
  if (e.key !== 'Escape') return;
  if (comp.state.lb >= 0) { comp.setState({ lb: -1 }); return; }
  if (comp.state.legal) comp.setState({ legal: null });
  else if (comp.state.booking) comp.setState({ booking: false });
});
function start() {
  root = document.getElementById('app'); tplEl = document.getElementById('tpl');
  var lang = 'en';
  try {
    var saved = localStorage.getItem('ccd-lang');
    if (saved === 'de' || saved === 'en') lang = saved;
    else {
      var langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ''];
      if (String(langs[0] || '').toLowerCase().indexOf('de') === 0) lang = 'de';
    }
  } catch (e) {}
  comp = new Component({ accent: '#D4AF37', startLanguage: lang });
  render();
  if (location.hash.length > 1) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
