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
  var FX = { k: "" };
  LSx.fx = FX;
  var FXS = [
    ["", "None", "\uD83D\uDEAB", ""],
    ["halo", "Gold halo", "\uD83D\uDE07", "Face"], ["ears", "Cat ears", "\uD83D\uDC31", "Face"], ["stars", "Star glasses", "\uD83E\uDD29", "Face"], ["blush", "Heart cheeks", "\uD83E\uDD70", "Face"],
    ["hearts", "Floating hearts", "\uD83D\uDC96", "Screen"], ["confetti", "Confetti", "\uD83C\uDF89", "Screen"], ["snow", "Snow", "\u2744\uFE0F", "Screen"], ["neon", "Neon frame", "\uD83D\uDFE6", "Screen"],
    ["warm", "Warm", "\uD83C\uDF05", "Colour"], ["cool", "Cool", "\uD83E\uDDCA", "Colour"], ["bw", "Black & white", "\uD83D\uDDA4", "Colour"]
  ];
  var FACEFX = { halo: 1, ears: 1, stars: 1, blush: 1 };
  function beauty() { return ROWS.some(function (r) { return B[r[0]] > 0; }); }
  function any() { return beauty() || !!FX.k; }

  /* ---------- our own effects, drawn into the video so viewers see them ---------- */
  function star(x, cx, cy, r) { x.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .48 : r; x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.closePath(); }
  function heart(x, cx, cy, s) { x.beginPath(); x.moveTo(cx, cy + s * .8); x.bezierCurveTo(cx - s * 1.4, cy - s * .1, cx - s * .7, cy - s * 1.1, cx, cy - s * .35); x.bezierCurveTo(cx + s * .7, cy - s * 1.1, cx + s * 1.4, cy - s * .1, cx, cy + s * .8); x.closePath(); }
  function rnd(i, k) { var v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }
  function drawFx(x, w, h, m, t) {
    var k = FX.k; if (!k) return;
    var u = Math.min(w, h), i;
    x.save();
    if (k === "warm" || k === "cool") { x.globalCompositeOperation = "soft-light"; x.fillStyle = k === "warm" ? "rgba(255,140,40,.75)" : "rgba(40,130,255,.75)"; x.fillRect(0, 0, w, h); }
    else if (k === "bw") { x.globalCompositeOperation = "saturation"; x.fillStyle = "#000"; x.fillRect(0, 0, w, h); }
    else if (k === "hearts") {
      for (i = 0; i < 18; i++) { var p = (t * (.07 + rnd(i, 1) * .08) + rnd(i, 2)) % 1; x.globalAlpha = Math.min(1, (1 - p) * 2) * .9; x.fillStyle = ["#ff3b7a", "#ff8fb3", "#c25bff"][i % 3]; heart(x, rnd(i, 3) * w + Math.sin(t * 2 + i) * u * .03, h * (1.05 - p * 1.1), u * (.018 + rnd(i, 4) * .022)); x.fill(); }
    } else if (k === "confetti") {
      for (i = 0; i < 70; i++) { var q = (t * (.12 + rnd(i, 1) * .14) + rnd(i, 2)) % 1; x.save(); x.translate(rnd(i, 3) * w + Math.sin(t * 3 + i) * u * .02, q * h * 1.1 - h * .05); x.rotate(t * 4 + i); x.fillStyle = ["#ffd23f", "#3ec6ff", "#ff4fa3", "#2ee66b", "#ffffff"][i % 5]; x.fillRect(-u * .011, -u * .006, u * .022, u * .012); x.restore(); }
    } else if (k === "snow") {
      x.fillStyle = "#fff";
      for (i = 0; i < 90; i++) { var s = (t * (.05 + rnd(i, 1) * .09) + rnd(i, 2)) % 1; x.globalAlpha = .55 + rnd(i, 4) * .45; x.beginPath(); x.arc(rnd(i, 3) * w + Math.sin(t + i) * u * .03, s * h, u * (.003 + rnd(i, 5) * .007), 0, 7); x.fill(); }
    } else if (k === "neon") {
      var g = x.createLinearGradient(0, 0, w, h), hue = (t * 40) % 360;
      g.addColorStop(0, "hsl(" + hue + ",100%,60%)"); g.addColorStop(1, "hsl(" + (hue + 140) % 360 + ",100%,60%)");
      x.strokeStyle = g; x.lineWidth = u * .022; x.shadowColor = "hsl(" + hue + ",100%,60%)"; x.shadowBlur = u * .05; x.strokeRect(u * .02, u * .02, w - u * .04, h - u * .04);
    } else if (m) {
      var fw = m.fw, ry = m.ry, ang = Math.atan2(-m.ax[0], m.ax[1]), c = Math.cos(ang), sn = Math.sin(ang);
      var loc = function (q) { var dx = q[0] - m.fc[0], dy = q[1] - m.fc[1]; return [dx * c + dy * sn, -dx * sn + dy * c]; };
      var eL = loc(m.eyeL), eR = loc(m.eyeR);
      x.translate(m.fc[0], m.fc[1]); x.rotate(ang);
      if (k === "halo") {
        var y = -ry * 1.3 + Math.sin(t * 2.5) * fw * .02;
        x.strokeStyle = "#ffd23f"; x.lineWidth = fw * .07; x.shadowColor = "#ffe98a"; x.shadowBlur = fw * .18;
        x.beginPath(); x.ellipse(0, y, fw * .42, fw * .12, 0, 0, 7); x.stroke();
        x.fillStyle = "#fff6c2"; for (i = 0; i < 4; i++) { var a = t * 1.6 + i * 1.57; star(x, Math.cos(a) * fw * .42, y + Math.sin(a) * fw * .12, fw * .035); x.fill(); }
      } else if (k === "ears") {
        [-1, 1].forEach(function (d) {
          x.fillStyle = "#2b2b33"; x.beginPath(); x.moveTo(d * fw * .48, -ry * .72); x.lineTo(d * fw * .46, -ry * 1.38); x.lineTo(d * fw * .14, -ry * .98); x.closePath(); x.fill();
          x.fillStyle = "#ff8fb3"; x.beginPath(); x.moveTo(d * fw * .42, -ry * .86); x.lineTo(d * fw * .42, -ry * 1.22); x.lineTo(d * fw * .23, -ry * 1.0); x.closePath(); x.fill();
        });
      } else if (k === "stars") {
        var r = m.eyeW * .95;
        x.strokeStyle = "#ffd23f"; x.lineWidth = Math.max(2, fw * .025); x.fillStyle = "rgba(255,60,140,.55)";
        x.beginPath(); x.moveTo(eL[0] + r * .5, eL[1]); x.quadraticCurveTo((eL[0] + eR[0]) / 2, eL[1] - r * .35, eR[0] - r * .5, eR[1]); x.stroke();
        [eL, eR].forEach(function (e) { star(x, e[0], e[1], r); x.fill(); x.stroke(); });
      } else if (k === "blush") {
        [eL, eR].forEach(function (e) {
          var cx = e[0] * 1.18, cy = e[1] + fw * .26;
          x.fillStyle = "rgba(255,80,130,.55)"; heart(x, cx, cy, fw * .075 * (1 + Math.sin(t * 4) * .06)); x.fill();
        });
      }
    }
    x.restore();
  }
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
    var oc = document.createElement("canvas"); oc.width = cv.width; oc.height = cv.height;
    var ox = oc.getContext("2d");
    var dead = false, pts = null, miss = 0, n = 0;
    loadFace();
    function track() {
      if (!lm || !(B.smooth || B.slim || B.eyes || B.nose || FACEFX[FX.k])) { if (!lm) pts = null; return; }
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
      var m = pts ? measure(pts, w, h) : null;
      render(g, v, w, h, beauty() ? m : null);
      if (oc.width !== w || oc.height !== h) { oc.width = w; oc.height = h; }
      ox.drawImage(cv, 0, 0, w, h);
      drawFx(ox, w, h, m, performance.now() / 1000);
    }
    function loop() {
      if (dead) return;
      try { draw(); } catch (e) { /* keep going */ }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); else setTimeout(loop, 33);
    }
    v.play().catch(function () {}); loop();
    var out = oc.captureStream(30), ot = out.getVideoTracks()[0], os = ot.stop.bind(ot);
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
    if (document.querySelector(".preview.pin")) { if (LSx.restartCam) LSx.restartCam(); return; }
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
  function fxSheet() {
    if (document.getElementById("fxOv")) return;
    var ov = document.createElement("div"); ov.id = "fxOv";
    var live = !!document.querySelector(".preview.pin"), group = "";
    var h = '<div class="bt-sh"><div class="bt-top"><b>\u2728 Effects</b><button type="button" class="bt-x">\u2715</button></div><p class="bt-p">Your viewers see the effect too.</p><p class="bt-p" id="btStat" style="color:#ffc93c;margin:0"></p>';
    h += '<div class="fx-g">';
    FXS.forEach(function (f) {
      if (f[3] !== group) { group = f[3]; h += '</div><div class="fx-h">' + group + '</div><div class="fx-g">'; }
      h += '<button type="button" data-fx="' + f[0] + '" class="' + (FX.k === f[0] ? "on" : "") + '"><i>' + f[2] + "</i>" + f[1] + "</button>";
    });
    h += '</div><button type="button" class="fx-more">\uD83C\uDF9E\uFE0F Layout, background, video and music</button></div>';
    ov.innerHTML = h; document.body.appendChild(ov);
    if (FACEFX[FX.k]) { status(); loadFace(); }
    ov.addEventListener("click", function (e) {
      if (e.target === ov || e.target.closest(".bt-x")) { ov.remove(); return; }
      if (e.target.closest(".fx-more")) { ov.remove(); var o = document.querySelector('#gsTools [data-k="fx"]'); if (o && !document.querySelector(".preview.pin")) { o.dataset.pass = "1"; o.click(); } else { var t = document.getElementById("hbTools"); if (t) t.click(); } return; }
      var c = e.target.closest("[data-fx]"); if (!c) return;
      FX.k = c.dataset.fx;
      [].forEach.call(ov.querySelectorAll("[data-fx]"), function (x) { x.classList.toggle("on", x === c); });
      if (FACEFX[FX.k]) { status(); loadFace(); }
      changed();
    });
  }
  LSx.fxSheet = fxSheet;
  document.addEventListener("click", function (e) {
    var o = e.target.closest && e.target.closest('#gsTools [data-k="fx"]'); if (!o) return;
    if (o.dataset.pass) { delete o.dataset.pass; return; }
    e.preventDefault(); e.stopPropagation(); fxSheet();
  }, true);
  function tick() {
    var t = document.getElementById("gsTools"); if (!t || document.getElementById("btBtn")) return;
    var b = document.createElement("button"); b.type = "button"; b.id = "btBtn"; b.innerHTML = "<i>\uD83E\uDE84</i><span>Beautify</span>";
    var f = t.querySelector('[data-k="flip"]'); if (f) f.insertAdjacentElement("afterend", b); else t.insertBefore(b, t.firstChild);
    b.onclick = openSheet;
  }
  setInterval(tick, 500);

  LSx.btTest = { makeGL: makeGL, render: render, measure: measure, values: B, drawFx: drawFx };
})();
