// Sky Lantern Run — a small hand-rolled WebGL renderer.
// One shader for everything: vertex colour, lambert sun, sunset fog and an
// emissive channel for lamps, rings and instruments that must glow.

export const mat = {
  identity: () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1],
  mul(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  },
  perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return [f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) * nf,-1,
      0,0,2 * far * near * nf,0];
  },
  translate(x, y, z) {
    return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1];
  },
  scale(s) { return [s,0,0,0, 0,s,0,0, 0,0,s,0, 0,0,0,1]; },
  rotX(a) { const c = Math.cos(a), s = Math.sin(a);
    return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a);
    return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a);
    return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; },
  // Camera looks along -z of its own frame; yaw 0 faces north (-z world).
  view(x, y, z, yaw, pitch, roll) {
    // Inverse of the model orientation Ry(-yaw)·Rx(pitch)·Rz(-roll).
    let m = mat.rotZ(roll);
    m = mat.mul(m, mat.rotX(-pitch));
    m = mat.mul(m, mat.rotY(yaw));
    return mat.mul(m, mat.translate(-x, -y, -z));
  },
  model(x, y, z, yaw, pitch, roll, s = 1) {
    let m = mat.translate(x, y, z);
    m = mat.mul(m, mat.rotY(-yaw));
    m = mat.mul(m, mat.rotX(pitch));
    m = mat.mul(m, mat.rotZ(roll));
    return mat.mul(m, mat.scale(s));
  },
};

const VERT = `
attribute vec3 aPos; attribute vec3 aNorm; attribute vec4 aCol;
uniform mat4 uMVP; uniform mat4 uModel;
varying vec3 vNorm; varying vec4 vCol; varying vec3 vWorld;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNorm = mat3(uModel) * aNorm;
  vCol = aCol;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

const FRAG = `
precision mediump float;
varying vec3 vNorm; varying vec4 vCol; varying vec3 vWorld;
uniform vec3 uCam; uniform vec3 uSun; uniform float uTime;
void main() {
  vec3 n = normalize(vNorm);
  float diff = max(dot(n, normalize(uSun)), 0.0);
  vec3 sky = mix(vec3(0.34,0.38,0.62), vec3(0.85,0.72,0.78), n.y * 0.5 + 0.5);
  vec3 lit = vCol.rgb * (sky * 0.78 + vec3(1.0,0.62,0.38) * diff * 0.95);
  lit += vCol.rgb * vCol.a * 1.35;
  float dist = length(vWorld - uCam);
  float fog = 1.0 - exp(-dist * 0.00016);
  vec3 fogCol = mix(vec3(0.98,0.62,0.42), vec3(0.55,0.48,0.72),
    clamp((vWorld.y - 40.0) / 700.0, 0.0, 1.0));
  gl_FragColor = vec4(mix(lit, fogCol, fog * 0.82), 1.0);
}`;

// Sky dome + sea share a second, simpler program drawn first.
const SKY_VERT = `
attribute vec3 aPos; varying vec3 vDir; uniform mat4 uMVP;
void main() { vDir = aPos; gl_Position = uMVP * vec4(aPos, 1.0); }`;
const SKY_FRAG = `
precision mediump float; varying vec3 vDir; uniform float uTime;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.08, 1.0);
  vec3 col = mix(vec3(1.0,0.55,0.30), vec3(0.98,0.72,0.48), smoothstep(0.0,0.16,h));
  col = mix(col, vec3(0.36,0.42,0.72), smoothstep(0.12,0.55,h));
  col = mix(col, vec3(0.13,0.18,0.42), smoothstep(0.5,1.0,h));
  vec3 sunDir = normalize(vec3(-0.55,0.16,-0.82));
  float s = max(dot(d, sunDir), 0.0);
  col += vec3(1.0,0.55,0.25) * pow(s, 18.0) * 0.55;
  col += vec3(1.0,0.80,0.50) * pow(s, 350.0) * 1.6;
  col += vec3(1.0,0.95,0.85) * smoothstep(0.9993,0.9997,s) * 2.2;
  gl_FragColor = vec4(col, 1.0);
}`;

function program(gl, vert, frag) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  };
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vert));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(p));
  return p;
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    this.canvas = canvas;
    this.prog = program(gl, VERT, FRAG);
    this.skyProg = program(gl, SKY_VERT, SKY_FRAG);
    this.loc = {};
    for (const n of ['aPos', 'aNorm', 'aCol'])
      this.loc[n] = gl.getAttribLocation(this.prog, n);
    this.uni = {};
    for (const n of ['uMVP', 'uModel', 'uCam', 'uSun', 'uTime'])
      this.uni[n] = gl.getUniformLocation(this.prog, n);
    this.skyLoc = gl.getAttribLocation(this.skyProg, 'aPos');
    this.skyUni = gl.getUniformLocation(this.skyProg, 'uMVP');
    this.skyTime = gl.getUniformLocation(this.skyProg, 'uTime');
    // Unit cube for the sky dome, scaled up around the camera each frame.
    const cube = [];
    for (const [x, y, z] of [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
      [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]) cube.push(x, y, z);
    const idx = [0,1,2,0,2,3, 4,6,5,4,7,6, 0,4,5,0,5,1,
      2,6,7,2,7,3, 0,3,7,0,7,4, 1,5,6,1,6,2];
    this.skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER,
      new Float32Array(idx.flatMap(i => cube.slice(i * 3, i * 3 + 3))),
      gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
  }

  buffer(mesh) {
    const gl = this.gl, buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.v), gl.STATIC_DRAW);
    return { buf, count: mesh.v.length / 10 };
  }
  dynamicBuffer(maxVerts) {
    const gl = this.gl, buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, maxVerts * 10 * 4, gl.DYNAMIC_DRAW);
    return { buf, count: 0, max: maxVerts };
  }
  upload(slot, mesh) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(mesh.v));
    slot.count = mesh.v.length / 10;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    const w = Math.floor(innerWidth * dpr), h = Math.floor(innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    return w / h;
  }

  begin(cam, time) {
    const gl = this.gl, aspect = this.resize();
    this.cam = cam; this.time = time;
    this.proj = mat.perspective(1.12, aspect, 0.5, 14000);
    this.viewM = mat.view(cam.x, cam.y, cam.z, cam.yaw, cam.pitch, cam.roll);
    gl.clearColor(0.98, 0.62, 0.42, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // Sky first, depth writes off, centred on the camera.
    gl.useProgram(this.skyProg);
    gl.depthMask(false);
    const skyM = mat.mul(this.proj, mat.mul(
      mat.view(0, 0, 0, cam.yaw, cam.pitch, cam.roll), mat.scale(9000)));
    gl.uniformMatrix4fv(this.skyUni, false, skyM);
    gl.uniform1f(this.skyTime, time);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.enableVertexAttribArray(this.skyLoc);
    gl.vertexAttribPointer(this.skyLoc, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
    gl.disableVertexAttribArray(this.skyLoc);
    gl.depthMask(true);
    gl.useProgram(this.prog);
    gl.uniform3f(this.uni.uCam, cam.x, cam.y, cam.z);
    gl.uniform3f(this.uni.uSun, -0.55, 0.34, -0.82);
    gl.uniform1f(this.uni.uTime, time);
  }

  draw(slot, model) {
    if (!slot.count) return;
    const gl = this.gl, stride = 10 * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.buf);
    gl.enableVertexAttribArray(this.loc.aPos);
    gl.enableVertexAttribArray(this.loc.aNorm);
    gl.enableVertexAttribArray(this.loc.aCol);
    gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(this.loc.aNorm, 3, gl.FLOAT, false, stride, 12);
    gl.vertexAttribPointer(this.loc.aCol, 4, gl.FLOAT, false, stride, 24);
    gl.uniformMatrix4fv(this.uni.uModel, false, model);
    gl.uniformMatrix4fv(this.uni.uMVP, false,
      mat.mul(this.proj, mat.mul(this.viewM, model)));
    gl.drawArrays(gl.TRIANGLES, 0, slot.count);
  }
}
