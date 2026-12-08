// Pergamino volador: aparece enrollado a un metro de la vista, gira en el aire, se desenrolla y se acerca
// para leerse; al cerrarse se vuelve a enrollar y se va volando. El texto nítido lo muestra después la UI (#scroll).
import * as THREE from 'three';

const W = 0.56, H = 0.38; // lámina desplegada (m)
const OPEN = 1.9, CLOSE = 0.6; // duración de cada animación (s)
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const seg = (t: number, a: number, b: number) => ease((t - a) / (b - a));

export type ScrollPhase = 'abriendo' | 'abierto' | 'cerrando' | null;

export class FlyingScroll {
  group = new THREE.Group();
  phase: ScrollPhase = null;
  private t = 0;
  private paper: THREE.Mesh;
  private tex: THREE.CanvasTexture;
  private canvas = document.createElement('canvas');
  private rollers: THREE.Group[] = [];
  private fwd = new THREE.Vector3(); private up = new THREE.Vector3();
  private spinQ = new THREE.Quaternion(); private axisY = new THREE.Vector3(0, 1, 0);
  /** al terminar de abrirse (para mostrar el texto en papel nítido) */
  onOpened: () => void = () => {};

  constructor() {
    this.canvas.width = 1024; this.canvas.height = 700;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    // sin luces ni niebla: se ve igual en el bosque, en las salas y en la mazmorra; siempre delante de todo
    const top = (m: THREE.Material) => { m.depthTest = false; m.depthWrite = false; m.toneMapped = false; (m as THREE.MeshBasicMaterial).fog = false; return m; };
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(1, H, 1, 1), top(new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.DoubleSide, transparent: true })));
    this.group.add(this.paper);
    const wood = top(new THREE.MeshBasicMaterial({ color: 0x5a3416 })), gold = top(new THREE.MeshBasicMaterial({ color: 0xd9a845 }));
    const roll = top(new THREE.MeshBasicMaterial({ color: 0xe6d3a4 }));
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, H + 0.01, 16), roll)); // papel enrollado
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, H + 0.1, 10), wood)); // varilla
      for (const e of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 8), gold); k.position.y = e * (H / 2 + 0.055); g.add(k); }
      g.userData.side = s;
      this.rollers.push(g); this.group.add(g);
    }
    this.group.traverse((o) => { o.renderOrder = 999; o.frustumCulled = false; });
    this.group.visible = false;
  }

  /** Pinta la lámina: papel ahuesado con el mensaje (se lee mientras se despliega). */
  private paint(place: string, text: string) {
    const c = this.canvas.getContext('2d')!, w = this.canvas.width, h = this.canvas.height;
    const g = c.createRadialGradient(w * 0.35, h * 0.3, 40, w * 0.5, h * 0.5, w * 0.7);
    g.addColorStop(0, '#fbf3df'); g.addColorStop(0.7, '#ecdcb6'); g.addColorStop(1, '#d6bd8a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#8a5a22'; c.font = '600 30px Georgia, serif'; c.textAlign = 'center';
    c.fillText(place.toUpperCase().split('').join(' '), w / 2, 92);
    c.fillStyle = '#2e2216'; c.font = '44px "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
    const lines: string[] = [];
    let cur = '';
    for (const wd of text.split(' ')) { const t = cur ? `${cur} ${wd}` : wd; if (c.measureText(t).width > w - 150 && cur) { lines.push(cur); cur = wd; } else cur = t; }
    if (cur) lines.push(cur);
    const lh = 60, y0 = h / 2 - ((lines.length - 1) * lh) / 2 + 30;
    lines.forEach((l, i) => c.fillText(l, w / 2, y0 + i * lh));
    this.tex.needsUpdate = true;
  }

  open(place: string, text: string) {
    this.paint(place, text);
    this.phase = 'abriendo'; this.t = 0; this.group.visible = true;
  }
  close() { if (this.phase === 'abriendo' || this.phase === 'abierto') { this.phase = 'cerrando'; this.t = 0; this.group.visible = true; } }

  /** Cada cuadro: anima y ubica el pergamino delante de la cámara (en la escena actual). */
  update(dt: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    if (!this.phase) return;
    if (this.group.parent !== scene) scene.add(this.group);
    this.t += dt;
    let dist = 1, open = 1, spin = 0, s = 1, lift = 0;
    if (this.phase === 'abriendo') {
      const t = this.t;
      s = seg(t, 0, 0.3); // aparece
      spin = (1 - seg(t, 0, 1.25)) * Math.PI * 3; // gira una vuelta y media mientras frena
      open = seg(t, 0.35, 1.35); // se desenrolla
      dist = 1 - 0.38 * seg(t, 1.0, OPEN); // y se acerca
      // desplegado: lo reemplaza el papel nítido de la interfaz (con sus mismos rodillos)
      if (t >= OPEN) { this.phase = 'abierto'; this.t = 0; this.group.visible = false; this.onOpened(); }
    } else if (this.phase === 'abierto') {
      dist = 0.62; lift = Math.sin(this.t * 1.6) * 0.004;
    } else {
      const t = this.t;
      open = 1 - seg(t, 0, 0.3); // se enrolla
      dist = 0.62 + 0.9 * seg(t, 0.2, CLOSE); lift = 0.5 * seg(t, 0.25, CLOSE); // y se va volando hacia arriba
      spin = seg(t, 0.15, CLOSE) * Math.PI * 1.5; s = 1 - seg(t, 0.4, CLOSE);
      if (t >= CLOSE) { this.phase = null; this.group.visible = false; this.group.removeFromParent(); return; }
    }
    // en pantallas angostas (celular vertical) se mantiene más lejos para que entre de costado a costado
    const need = (W + 0.1) / 0.86 / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * cam.aspect);
    dist *= Math.max(1, need / 0.62);
    const w = 0.03 + (W - 0.03) * open;
    this.paper.scale.x = w;
    // se descubre primero el centro del papel: la textura se recorta por los costados
    this.tex.repeat.x = Math.max(0.001, open); this.tex.offset.x = (1 - this.tex.repeat.x) / 2;
    for (const r of this.rollers) r.position.x = (r.userData.side as number) * (w / 2 + 0.02);
    cam.getWorldDirection(this.fwd);
    this.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    this.group.position.copy(cam.position).addScaledVector(this.fwd, dist).addScaledVector(this.up, lift - 0.01);
    this.spinQ.setFromAxisAngle(this.axisY, spin);
    this.group.quaternion.copy(cam.quaternion).multiply(this.spinQ);
    this.group.scale.setScalar(Math.max(0.001, s));
  }
}
