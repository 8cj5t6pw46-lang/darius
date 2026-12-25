// CCD Detailing: live 3D car (three.js, MIT licence). Model: "BMW M4 Competition M Package" by SRT Performance, CC BY 4.0, edited.
import { WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, BufferGeometry, BufferAttribute, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, BoxGeometry, Color, Vector3, PMREMGenerator, Data3DTexture, RedFormat, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter, Texture, RepeatWrapping, SRGBColorSpace, ACESFilmicToneMapping, NoBlending, NormalBlending, DoubleSide } from 'three';
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js';
var VW = 1200, VH = 640;
function img(src) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = src; }); }
function tex(im, srgb) { var t = new Texture(im); t.wrapS = t.wrapT = RepeatWrapping; t.flipY = false; t.anisotropy = 4; t.minFilter = LinearMipmapLinearFilter; if (srgb) t.colorSpace = SRGBColorSpace; t.needsUpdate = true; return t; }
function parse(buf) {
  var u = new Uint8Array(buf); if (u[0] === 31 && u[1] === 139) u = gunzipSync(u); if (u.byteOffset % 4) u = u.slice();
  var b = u.buffer, o = u.byteOffset, hl = new DataView(b, o, 4).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl))), s = o + 4 + hl;
  h.geo = h.g.map(function (g) {
    var n = g.nv, pl = new Uint8Array(b, s + g.pl, n * 3), ph = new Uint8Array(b, s + g.ph, n * 3), P = new Float32Array(n * 3), i, c, a, x;
    for (c = 0; c < 3; c++) for (a = 0, i = 0; i < n; i++) { x = pl[i + c * n] | ph[i + c * n] << 8; x = (x >> 1) ^ -(x & 1); a = (a + x) & 65535; P[i * 3 + c] = a / 65535 * h.sp + h.lo[c]; }
    var N = new Int8Array(b, s + g.n, n * 4), M = new Int8Array(n * 4); for (i = 0; i < n; i++) for (c = 0; c < 4; c++) M[i * 4 + c] = N[i + c * n];
    var q = new BufferGeometry(); q.setAttribute('position', new BufferAttribute(P, 3)); q.setAttribute('normal', new BufferAttribute(M, 4, true));
    if (g.c >= 0) { var C = new Uint8Array(b, s + g.c, n * 4), K = new Uint8Array(n * 4); for (i = 0; i < n; i++) for (c = 0; c < 4; c++) K[i * 4 + c] = C[i + c * n]; q.setAttribute('tint', new BufferAttribute(K, 4, false)); }
    if (g.u >= 0) { var U = new Float32Array(b, s + g.u, n * 2), W = new Float32Array(n * 2); for (i = 0; i < n; i++) { W[i * 2] = U[i]; W[i * 2 + 1] = U[i + n]; } q.setAttribute('uv', new BufferAttribute(W, 2)); }
    var l = new Uint8Array(b, s + g.xl, g.ni), m = new Uint8Array(b, s + g.xm, g.ni), t = new Uint8Array(b, s + g.xh, g.ni), I = new Uint32Array(g.ni), hi = 0;
    for (i = 0; i < g.ni; i++) { x = l[i] | m[i] << 8 | t[i] << 16; I[i] = hi - x; if (!x) hi++; }
    q.setIndex(new BufferAttribute(I, 1)); return q;
  });
  h.vi = new Uint32Array(b, s + h.vox[1], h.vox[0]); h.vn = new Int8Array(b, s + h.vox[2], h.vox[0] * 4); return h;
}
function studio(r) {
  var e = new Scene(); e.background = new Color(.02, .021, .025);
  function box(x, y, z, w, h, d, i, tx) { var m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(i, i * 1.01, i * 1.05) })); m.position.set(x, y, z); if (tx) m.rotation.z = tx; e.add(m); }
  box(-2.6, 6, 0, 1.3, .1, 12, 13); box(2.6, 6, 0, 1.3, .1, 12, 13); box(0, 6.6, -1, .5, .1, 9, 6);          // light strips on the ceiling
  box(-9, 2.6, 1, .1, 1.5, 12, 3.6); box(9, 2.6, 1, .1, 1.5, 12, 3.6); box(0, 3.4, 11, 11, 1.1, .1, 4.2); box(0, 3, -11, 9, 1, .1, 2.6);
  box(-7.5, 1.2, 8, 1.4, 3.4, .1, 1.6); box(7.5, 1.2, 8, 1.4, 3.4, .1, 1.6); box(0, -2.2, 0, 26, .1, 26, .05);
  var p = new PMREMGenerator(r), t = p.fromScene(e, .012, .1, 60); p.dispose(); return t.texture;
}
window.CCDCar = function (view, F) {
  return Promise.all([fetch(F.car).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }), img(F.mud), img(F.rim), img(F.tyre), img(F.carbon)]).then(function (d) {
    var r = new WebGLRenderer({ canvas: view, alpha: true, antialias: true, powerPreference: 'default' }); r.setClearColor(0, 0); r.autoClear = false; r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
    var h = parse(d[0]), S = new Scene(), root = new Group(); S.add(root); S.environment = studio(r);
    var gr = h.grid, cells = new Uint8Array(gr[0] * gr[1] * gr[2]).fill(255), D3 = new Data3DTexture(cells, gr[0], gr[1], gr[2]); D3.format = RedFormat; D3.type = UnsignedByteType; D3.minFilter = D3.magFilter = LinearFilter; D3.unpackAlignment = 1; D3.needsUpdate = true;
    var U = { uD: { value: D3 }, uM: { value: tex(d[1]) }, uO: { value: new Vector3(gr[3], gr[4], gr[5]) }, uS: { value: new Vector3(gr[0], gr[1], gr[2]).multiplyScalar(gr[6]) }, uW: { value: 1 }, uG: { value: 0 } };
    function mat(m, tint) {
      m.side = DoubleSide; m.customProgramCacheKey = function () { return (tint ? 't' : 'p') + m.type; };
      m.onBeforeCompile = function (s) {
        Object.assign(s.uniforms, U);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;varying vec3 vQ;varying float vA;' + (tint ? 'attribute vec4 tint;varying vec3 vC;varying vec2 vR;' : ''))
          .replace('attribute vec3 normal;', 'attribute vec4 normal;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=aoN.xyz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vQ=aoN.xyz;vA=max(0.,aoN.w);' + (tint ? 'vC=tint.rgb/255.;vC*=vC;vR=vec2(floor(tint.a/16.),mod(tint.a,16.))/15.;' : ''))
          .replace('#include <common>', '#include <common>\nattribute vec4 aoN;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;varying vec3 vQ;varying float vA;uniform mediump sampler3D uD;uniform sampler2D uM;uniform vec3 uO;uniform vec3 uS;uniform float uW;uniform float uG;float mudA;' + (tint ? 'varying vec3 vC;varying vec2 vR;' : '') +
          'vec3 mud(vec3 p,vec3 n){vec3 w=abs(n)+.001;w*=w;w/=w.x+w.y+w.z;return texture2D(uM,p.yz).rgb*w.x+texture2D(uM,p.xz+.37).rgb*w.y+texture2D(uM,p.xy+.71).rgb*w.z;}')
          .replace('#include <color_fragment>', 'if(uG>0.&&vP.y>.95)discard;\n' + (tint ? 'diffuseColor.rgb*=vC;' : '') + 'mudA=0.;float W=texture(uD,(vP-uO)/uS).r*uW;if(W>.004){vec3 n=normalize(vQ);vec3 P=vec3(vP.x,-vP.z,vP.y)*.53-vec3(0.,0.,.5);n=vec3(n.x,-n.z,n.y);' +
            'vec3 m=mud(P*.93,n),k=mud(P*2.9+.2,n),k2=mud(P*2.1+.55,n);float h=clamp(vP.y/1.5,0.,1.);float a1=length(vec2(vP.z-1.42,vP.y-.35)),a2=length(vec2(vP.z+1.42,vP.y-.35));float arch=max(1.-abs(a1-.46)*2.6,1.-abs(a2-.46)*2.6);' +
            'float f=.62-.62*h+(m.r-.5)*1.15+(k.r-.5)*.55+.30*clamp(arch,0.,1.);float film=smoothstep(.10,1.05,f)*.74+.13;float dots=max(smoothstep(.4,.75,k.g),smoothstep(.45,.8,k2.g)*.85)*smoothstep(1.05,.1,h+(.5-m.r)*.9);' +
            'float edge=smoothstep(0.,.8,W*1.25-(1.-m.r)*.5*(1.-W)-.05);mudA=clamp(film+dots*.42*(1.-film),0.,.93)*edge;' +
            'vec3 e=mix(vec3(.40,.31,.21),vec3(.17,.11,.065),clamp(dots*.75+(k.b-.5)*.9+(m.r-.45)*.8,0.,1.));diffuseColor.rgb=mix(diffuseColor.rgb,e,mudA);diffuseColor.a=max(diffuseColor.a,mix(diffuseColor.a,1.,mudA));}')
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(' + (tint ? 'vR.x' : 'roughness') + ',1.,mudA);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=' + (tint ? 'vR.y' : 'metalness') + '*(1.-mudA);')
          .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90*=1.-.85*mudA;material.specularColor*=1.-.7*mudA;\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=1.-mudA;\n#endif')
          .replace('#include <aomap_fragment>', 'float so=smoothstep(.02,.62,vA);reflectedLight.indirectDiffuse*=vA*vA*.35+vA*.65;reflectedLight.indirectSpecular*=so;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=so;\n#endif')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif(uG>0.){float k=uG*smoothstep(.95,.0,vP.y)*smoothstep(-.6,-.1,-abs(vQ.y)+.3);gl_FragColor=vec4(gl_FragColor.rgb*k,k*.5);}');
      };
      return m;
    }
    var mats = [
      mat(new MeshPhysicalMaterial({ color: 0x050507, metalness: 0, roughness: .3, clearcoat: 1, clearcoatRoughness: .02 })),
      mat(new MeshStandardMaterial({ color: 0xffffff }), true),
      mat(new MeshPhysicalMaterial({ map: tex(d[4], true), roughness: .4, clearcoat: 1, clearcoatRoughness: .04 })),
      mat(new MeshStandardMaterial({ map: tex(d[2], true), metalness: .55, roughness: .3, color: 0xffffff })),
      mat(new MeshStandardMaterial({ map: tex(d[3], true), roughness: .82, color: 0x9a9a9a })),
      mat(new MeshPhysicalMaterial({ color: 0x030304, roughness: .02, transparent: true, opacity: .78, specularIntensity: 1 })),
      mat(new MeshPhysicalMaterial({ color: 0x08080a, roughness: .02, transparent: true, opacity: .38 }))];
    var parts = h.geo.map(function (g, i) { g.setAttribute('aoN', g.getAttribute('normal')); g.deleteAttribute('normal'); g.setAttribute('normal', new BufferAttribute(new Int8Array(g.getAttribute('position').count * 3), 3, true)); var m = new Mesh(g, mats[i]); m.frustumCulled = false; m.renderOrder = i; if (i > 4) mats[i].depthWrite = false; root.add(m); return m; });
    // camera: car stands in the lower middle of a 1200 x 640 stage
    var EL = 8 * Math.PI / 180, DI = 12, LY = .80, cam = new PerspectiveCamera(2 * Math.atan(5.75 * VH / VW / 2 / DI) * 180 / Math.PI, VW / VH, 4, 30);
    cam.position.set(0, LY + DI * Math.sin(EL), DI * Math.cos(EL)); cam.lookAt(0, LY, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    var fo = VH / 2 / Math.tan(cam.fov * Math.PI / 360), CE = Math.cos(EL), SE = Math.sin(EL), wide = 0;
    function at(x, y, z, c, s) { var X = x * c + z * s, Z = z * c - x * s, Y = y - LY, q = DI - (Z * CE + Y * SE); return [VW / 2 + fo * X / q, VH / 2 - fo * (Y * CE - Z * SE) / q]; }
    var nv = h.vi.length, vx = new Float32Array(nv * 3), count = new Uint8Array(nv), dirt = new Float32Array(nv).fill(1), total = 0;
    for (var i = 0; i < nv; i++) { var e = h.vi[i], a = e % gr[0], b = Math.floor(e / gr[0]) % gr[1], c = Math.floor(e / gr[0] / gr[1]); vx[i * 3] = gr[3] + (a + .5) * gr[6]; vx[i * 3 + 1] = gr[4] + (b + .5) * gr[6]; vx[i * 3 + 2] = gr[5] + (c + .5) * gr[6]; if (h.vn[i * 4 + 3] && h.vn[i * 4 + 1] > -40 && vx[i * 3 + 1] > .16) { count[i] = 1; total++; } }
    view.addEventListener('webglcontextrestored', function () { S.environment = studio(r); });
    var api = {
      total: total, got: 0, at: at,
      reset: function () { dirt.fill(1); cells.fill(255); D3.needsUpdate = true; api.got = 0; U.uW.value = 1; },
      fade: function (k) { U.uW.value = k; },
      size: function (w, hh) { r.setPixelRatio(1); r.setSize(w, hh, false); },
      // sponge path in stage points (0..1): cleans what it covers and what faces the viewer
      scrub: function (x0, y0, x1, y1, dt, R, psi) {
        var c = Math.cos(psi), s = Math.sin(psi), qx = x0 * VW, qy = y0 * VH, ex = x1 * VW - qx, ey = y1 * VH - qy, len = ex * ex + ey * ey, power = Math.min(1, .045 * Math.sqrt(len) / 6 + dt * 2.6) * 2.4, hit = false;
        for (var i = 0, j = 0, k = 0; i < nv; i++, j += 3, k += 4) {
          var o = dirt[i]; if (o <= 0) continue; var nx = h.vn[k], ny = h.vn[k + 1], nz = h.vn[k + 2]; if ((nz * c - nx * s) * CE + ny * SE < -15) continue;
          var x = vx[j], z = vx[j + 2], X = x * c + z * s, Z = z * c - x * s, Y = vx[j + 1] - LY, q = fo / (DI - (Z * CE + Y * SE)), sx = VW / 2 + X * q - qx, sy = VH / 2 - (Y * CE - Z * SE) * q - qy;
          var t = len > 1 ? Math.max(0, Math.min(1, (sx * ex + sy * ey) / len)) : 1, ax = sx - ex * t, ay = sy - ey * t, d = (ax * ax + ay * ay) / (R * R); if (d >= 1) continue;
          var v = Math.max(0, o - power * (1 - d)); dirt[i] = v; cells[h.vi[i]] = v * 255; hit = true; if (count[i] && o > .3 && v <= .3) api.got++;
        }
        if (hit) D3.needsUpdate = true; return hit;
      },
      render: function (psi, mirror) {
        root.rotation.y = psi; r.clear();
        if (mirror > 0) { U.uG.value = mirror; root.scale.y = -1; mats.forEach(function (m, i) { m.blending = NoBlending; m.depthWrite = true; }); parts[1].visible = true; r.render(S, cam); r.clearDepth(); root.scale.y = 1; U.uG.value = 0; mats.forEach(function (m, i) { m.blending = NormalBlending; m.depthWrite = i < 5; }); }
        r.render(S, cam);
      }
    };
    return api;
  });
};
