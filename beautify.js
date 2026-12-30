/* MingleDeck Beautify: face-aware beauty filter (MediaPipe Face Landmarker + WebGL). */
(function () {
  "use strict";
  var md = navigator.mediaDevices;
  if (!md || !md.getUserMedia || !window.LS) return;
  var LSx = window.LS;
  var VER = "0.10.14";
  var LIB = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@" + VER;
  var MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
  var KEY = "ms_beautify";
  var ROWS = [["smooth", "Smooth skin"], ["slim", "Slim face"], ["eyes", "Bigger eyes"], ["nose", "Smaller nose"], ["bright", "Brighten"], ["glow", "Rosy glow"]];
  var B = {};
  ROWS.forEach(function (r) { B[r[0]] = 0; });
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved) ROWS.forEach(function (r) { B[r[0]] = Math.max(0, Math.min(100, +saved[r[0]] || 0)); });
  } catch (e) { /* ignore */ }
  LSx.bt = B;
  function any() { return ROWS.some(function (r) { return B[r[0]] > 0; }); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(B)); } catch (e) { /* ignore */ } }

  /* ---------- face tracking ---------- */
  var lm = null, loading = null, state = "idle";
  function status() {
    var el = document.getElementById("btStat");
    if (!el) return;
    el.textContent = state === "loading" ? "Loading face tools… (first time only)"
      : state === "failed" ? "Face shaping could not load. Check your internet and open Beautify again. Smooth, Brighten and Rosy still work."
      : "";
  }
  function loadFace() {
    if (lm) return Promise.resolve(lm);
    if (loading) return loading;
    state = "loading"; status();
    loading = (async function () {
      var v = await import(LIB + "/vision_bundle.mjs");
      var files = await v.FilesetResolver.forVisionTasks(LIB + "/wasm");
      var opt = function (d) { return { baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: "VIDEO", numFaces: 1 }; };
      try { lm = await v.FaceLandmarker.createFromOptions(files, opt("GPU")); }
      catch (e) { lm = await v.FaceLandmarker.createFromOptions(files, opt("CPU")); }
      state = "ready"; status();
      return lm;
    })().catch(function () { state = "failed"; loading = null; status(); return null; });
    return loading;
  }

  /* ---------- shader ---------- */
  var VS = "attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}";
  var FS = [
    "precision highp float;",
    "varying vec2 v;uniform sampler2D t;uniform vec2 res;",
    "uniform float face,smoothK,brightK,glowK,slimK,eyeK,noseK,fw;",
    "uniform vec2 eyeL,eyeR,noseC,mouth,fc,ax,browL,browR;",
    "uniform float eyeW,noseW,mouthW,rx,ry;",
    "uniform vec2 jaw[4];",
    "vec2 big(vec2 p,vec2 c,float r,float k){vec2 d=p-c;float q=length(d)/r;if(q<1.){d*=1.-k*(1.-q)*(1.-q);}return c+d;}",
    "vec2 warp(vec2 p){",
    "  for(int i=0;i<4;i++){vec2 j=jaw[i];float q=length(p-j)/(fw*.42);if(q<1.){float w=(1.-q*q);p-=(fc-j)*slimK*.085*w*w*(i<2?1.:.8);}}",
    "  p=big(p,eyeL,eyeW*1.15,eyeK*.3);p=big(p,eyeR,eyeW*1.15,eyeK*.3);",
    "  vec2 d=p-noseC;float q=length(d)/(noseW*1.15);",
    "  if(q<1.){vec2 side=vec2(ax.y,-ax.x);float s=dot(d,side);p+=side*s*noseK*.38*(1.-q)*(1.-q);}",
    "  return p;}",
    "float hole(vec2 p,vec2 c,float a,float b){vec2 d=p-c;vec2 side=vec2(ax.y,-ax.x);float e=length(vec2(dot(d,side)/a,dot(d,ax)/b));return smoothstep(.75,1.25,e);}",
    "float skinTone(vec3 c){float cb=.5-.1687*c.r-.3313*c.g+.5*c.b;float cr=.5+.5*c.r-.4187*c.g-.0813*c.b;",
    "  return smoothstep(.28,.33,cb)*(1.-smoothstep(.49,.53,cb))*smoothstep(.50,.53,cr)*(1.-smoothstep(.68,.72,cr));}",
    "void main(){",
    "  vec2 p=v*res;if(face>.5)p=warp(p);",
    "  vec3 c=texture2D(t,p/res).rgb;",
    "  if(smoothK>0.){",
    "    float m;",
    "    if(face>.5){vec2 d=p-fc;vec2 side=vec2(ax.y,-ax.x);float e=length(vec2(dot(d,side)/rx,dot(d,ax)/ry));",
    "      m=(1.-smoothstep(.85,1.12,e))*hole(p,eyeL,eyeW*.75,eyeW*.45)*hole(p,eyeR,eyeW*.75,eyeW*.45)",
    "        *hole(p,browL,eyeW*.8,eyeW*.28)*hole(p,browR,eyeW*.8,eyeW*.28)*hole(p,mouth,mouthW*.62,mouthW*.34);",
    "      m*=.35+.65*skinTone(c);",
    "    }else{m=skinTone(c);}",
    "    if(m>.01){",
    "      float rad=(face>.5?fw*.028:res.x*.012)*(.5+smoothK*.7);",
    "      vec3 sum=c;float ws=1.;",
    "      for(int i=0;i<24;i++){float fi=float(i);float an=fi*2.39996;float rr=rad*sqrt((fi+.5)/24.);",
    "        vec3 s=texture2D(t,(p+vec2(cos(an),sin(an))*rr)/res).rgb;vec3 df=s-c;float w=exp(-dot(df,df)/.018);sum+=s*w;ws+=w;}",
    "      c=mix(c,sum/ws,clamp(m*smoothK*1.15,0.,.95));",
    "    }",
    "  }",
    "  if(brightK>0.){c=pow(c,vec3(1./(1.+.38*brightK)));c+=.025*brightK;}",
    "  if(glowK>0.){vec3 tint=vec3(1.,.56,.66);vec3 sl=(1.-2.*tint)*c*c+2.*tint*c;c=mix(c,sl,glowK*.45);}",
    "  gl_FragColor=vec4(clamp(c,0.,1.),1.);}"
  ].join("\n");

  function makeGL(cv) {
    var gl = cv.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: false });
    if (!gl) return null;
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
      return s;
    }
    var a = sh(gl.VERTEX_SHADER, VS), b = sh(gl.FRAGMENT_SHADER, FS);
    if (!a || !b) return null;
    var pr = gl.createProgram(); gl.attachShader(pr, a); gl.attachShader(pr, b); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var U = {};
    ["res", "face", "smoothK", "brightK", "glowK", "slimK", "eyeK", "noseK", "fw", "eyeL", "eyeR", "noseC", "mouth", "fc", "ax", "browL", "browR", "eyeW", "noseW", "mouthW", "rx", "ry", "jaw[0]"]
      .forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
    return { gl: gl, U: U };
  }

  /* landmarks (0..1) -> measures in pixels */
  function measure(p, w, h) {
    function P(i) { return [p[i].x * w, p[i].y * h]; }
    function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
    function len(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
    var top = P(10), chin = P(152), l = P(234), r = P(454);
    var H = len(top, chin) || 1, ax = [(chin[0] - top[0]) / H, (chin[1] - top[1]) / H];
    return {
      fc: mid(top, chin), ax: ax, fw: len(l, r), rx: len(l, r) * .5, ry: H * .56,
      eyeL: mid(P(33), P(133)), eyeR: mid(P(362), P(263)), eyeW: (len(P(33), P(133)) + len(P(362), P(263))) / 2,
      browL: P(105), browR: P(334),
      noseC: mid(P(129), P(358)), noseW: len(P(129), P(358)),
      mouth: mid(P(13), P(14)), mouthW: len(P(61), P(291)),
      jaw: [].concat(P(172), P(397), P(150), P(379))
    };
  }

  function render(g, src, w, h, m) {
    var gl = g.gl, U = g.U;
    gl.viewport(0, 0, w, h);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
    gl.uniform2f(U.res, w, h);
    gl.uniform1f(U.face, m ? 1 : 0);
    gl.uniform1f(U.smoothK, B.smooth / 100); gl.uniform1f(U.brightK, B.bright / 100); gl.uniform1f(U.glowK, B.glow / 100);
    gl.uniform1f(U.slimK, B.slim / 100); gl.uniform1f(U.eyeK, B.eyes / 100); gl.uniform1f(U.noseK, B.nose / 100);
    if (m) {
      ["eyeL", "eyeR", "noseC", "mouth", "fc", "ax", "browL", "browR"].forEach(function (k) { gl.uniform2f(U[k], m[k][0], m[k][1]); });
      ["eyeW", "noseW", "mouthW", "rx", "ry", "fw"].forEach(function (k) { gl.uniform1f(U[k], m[k]); });
      gl.uniform2fv(U["jaw[0]"], new Float32Array(m.jaw));
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* ---------- camera pipeline ---------- */
  var active = 0;
  function build(raw) {
    var vt = raw.getVideoTracks()[0];
    var st = vt.getSettings ? vt.getSettings() : {};
    var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.srcObject = new MediaStream([vt]);
    var cv = document.createElement("canvas"); cv.width = st.width || 640; cv.height = st.height || 480;
    var g = makeGL(cv);
    if (!g) return raw;
    var dead = false, pts = null, miss = 0, n = 0;
    loadFace();
    function track() {
      if (!lm || !(B.smooth || B.slim || B.eyes || B.nose)) { if (!lm) pts = null; return; }
      if (n++ % 2 && pts) return;
      var res = lm.detectForVideo(v, performance.now());
      var f = res && res.faceLandmarks && res.faceLandmarks[0];
      if (!f) { if (++miss > 4) pts = null; return; }
      miss = 0;
      if (!pts) pts = f.map(function (q) { return { x: q.x, y: q.y }; });
      else f.forEach(function (q, i) { var o = pts[i], k = Math.hypot(q.x - o.x, q.y - o.y) > .02 ? .85 : .5; o.x += (q.x - o.x) * k; o.y += (q.y - o.y) * k; });
    }
    function draw() {
      if (v.readyState < 2 || !v.videoWidth) return;
      var w = v.videoWidth, h = v.videoHeight, s = Math.min(1, 1280 / Math.max(w, h));
      w = Math.round(w * s); h = Math.round(h * s);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      try { track(); } catch (e) { pts = null; }
      render(g, v, w, h, pts ? measure(pts, w, h) : null);
    }
    function loop() {
      if (dead) return;
      try { draw(); } catch (e) { /* keep going */ }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); else setTimeout(loop, 33);
    }
    v.play().catch(function () {}); loop();
    var out = cv.captureStream(30), ot = out.getVideoTracks()[0], os = ot.stop.bind(ot);
    ot.stop = function () {
      if (dead) return;
      dead = true; active = Math.max(0, active - 1);
      try { os(); } catch (e) { /* ignore */ }
      try { vt.stop(); } catch (e) { /* ignore */ }
      try { v.srcObject = null; var x = g.gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); } catch (e) { /* ignore */ }
    };
    var gs = ot.getSettings.bind(ot);
    ot.getSettings = function () { var a = {}; try { a = vt.getSettings() || {}; } catch (e) { /* ignore */ } var b = gs(); for (var k in b) a[k] = b[k]; return a; };
    raw.getAudioTracks().forEach(function (a) { out.addTrack(a); });
    active++;
    return out;
  }

  var prev = md.getUserMedia.bind(md);
  md.getUserMedia = async function (c) {
    var s = await prev(c);
    try {
      if (!c || !c.video || !any() || !document.getElementById("cam") || document.querySelector(".cm-ov")) return s;
      var chip = document.querySelector("#srcBox [data-src].on"); if (chip && chip.dataset.src !== "camera") return s;
      if (!HTMLCanvasElement.prototype.captureStream || !s.getVideoTracks().length) return s;
      return build(s);
    } catch (e) { return s; }
  };
  function restart() {
    if (document.querySelector(".preview.pin")) return;
    var b = document.getElementById("cam"); if (!b) return;
    if (/off camera/i.test(b.textContent)) { b.click(); setTimeout(function () { b.click(); }, 80); }
  }
  var rt = 0;
  function changed() {
    save();
    if (any() && !active) { clearTimeout(rt); rt = setTimeout(function () { if (!active) restart(); }, 500); }
  }

  /* ---------- panel ---------- */
  function openSheet() {
    if (document.getElementById("btOv")) return;
    var ov = document.createElement("div"); ov.id = "btOv";
    var cam = document.getElementById("cam"), off = cam && /on camera/i.test(cam.textContent);
    ov.innerHTML = '<div class="bt-sh"><div class="bt-top"><b>\u2728 Beautify</b><button type="button" class="bt-x">\u2715</button></div>'
      + '<p class="bt-p">' + (off ? "Turn on your camera to see the change." : "Move a slider. You see it on your face now.") + '</p><p class="bt-p" id="btStat" style="color:#ffc93c;margin:0"></p>'
      + ROWS.map(function (r) { return '<label class="bt-r"><span>' + r[1] + '</span><input type="range" min="0" max="100" step="1" data-k="' + r[0] + '" value="' + B[r[0]] + '"><em>' + B[r[0]] + "</em></label>"; }).join("")
      + '<div class="bt-act"><button type="button" class="bt-rs">Reset</button><button type="button" class="bt-ok">Done</button></div></div>';
    document.body.appendChild(ov);
    status(); loadFace();
    function close() { ov.remove(); }
    ov.querySelector(".bt-x").onclick = close; ov.querySelector(".bt-ok").onclick = close;
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    ov.addEventListener("input", function (e) { var k = e.target.dataset && e.target.dataset.k; if (!k) return; B[k] = +e.target.value; e.target.nextElementSibling.textContent = B[k]; changed(); });
    ov.querySelector(".bt-rs").onclick = function () {
      ROWS.forEach(function (r) { B[r[0]] = 0; });
      [].forEach.call(ov.querySelectorAll("input"), function (i) { i.value = 0; i.nextElementSibling.textContent = 0; });
      save();
    };
  }
  function tick() {
    var t = document.getElementById("gsTools"); if (!t || document.getElementById("btBtn")) return;
    var b = document.createElement("button"); b.type = "button"; b.id = "btBtn"; b.innerHTML = "<i>\uD83E\uDE84</i><span>Beautify</span>";
    var f = t.querySelector('[data-k="flip"]'); if (f) f.insertAdjacentElement("afterend", b); else t.insertBefore(b, t.firstChild);
    b.onclick = openSheet;
  }
  setInterval(tick, 500);

  LSx.btTest = { makeGL: makeGL, render: render, measure: measure, values: B };
})();
