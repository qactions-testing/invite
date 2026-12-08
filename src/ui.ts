// Interfaz: carga/inicio, HUD, lector de mensajes, mapa (M) y buscador (Ctrl+F).
import { INVITATION, PLACES } from './content/ideas';
import { Geo } from './world/geo';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export interface SearchEntry { id: string; label: string; place: string; isPlace: boolean }

export class UI {
  readerOpen = false; mapOpen = false; searchOpen = false; invitationOpen = false; noticeOpen = false; travelOpen = false; hintOpen = false;
  /** el juego anima el pergamino al cerrarse */
  onHintClose: () => void = () => {};
  onPick: (e: SearchEntry) => void = () => {};
  /** lugar tocado en el mapa → viaje rápido */
  onMapPick: (id: string) => void = () => {};
  private mapHits: MapHit[] = [];
  onClose: () => void = () => {};
  private entries: SearchEntry[] = [];
  private shown: SearchEntry[] = [];
  private sel = 0;
  private toastTimer = 0;

  constructor() {
    for (const p of PLACES) {
      this.entries.push({ id: p.id, label: p.name, place: p.kind === 'sala' ? 'sala' : 'lugar', isPlace: true });
      for (const o of p.objects) this.entries.push({ id: o.id, label: o.name, place: p.name, isPlace: false });
    }
    const input = $<HTMLInputElement>('search-input');
    input.addEventListener('input', () => this.filter(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { this.sel = Math.min(this.shown.length - 1, this.sel + 1); this.paint(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { this.sel = Math.max(0, this.sel - 1); this.paint(); e.preventDefault(); }
      else if (e.key === 'Enter') { const pick = this.shown[this.sel]; if (pick) { this.closeSearch(); this.onPick(pick); } e.preventDefault(); }
      else if (e.key === 'Escape') { this.closeSearch(); e.preventDefault(); }
      e.stopPropagation();
    });
    input.addEventListener('keyup', (e) => e.stopPropagation());
    // cerrar con un toque (o click): lector, mapa e invitación en cualquier lugar; el buscador, fuera de su caja
    const tapClose = (id: string, close: () => void, outsideOnly = false) => $(id).addEventListener('click', (e) => {
      if (performance.now() - this.openedAt < 400) return; // el mismo toque que lo abrió
      if (outsideOnly && e.target !== $(id)) return;
      close();
    });
    tapClose('reader', () => this.readerOpen && this.closeReader());
    tapClose('map', () => this.mapOpen && this.closeMap());
    tapClose('invitation', () => this.invitationOpen && this.closeInvitation());
    tapClose('search', () => this.searchOpen && this.closeSearch(), true);
    // mapa: tocar un lugar viaja hasta él (y no cierra el mapa por el toque)
    const cv = $<HTMLCanvasElement>('map-canvas');
    cv.addEventListener('click', (e) => {
      const hit = this.mapHit(cv, e.clientX, e.clientY);
      if (!hit) return;
      e.stopPropagation();
      if (performance.now() - this.openedAt < 400) return;
      this.onMapPick(hit.id);
    });
    cv.addEventListener('mousemove', (e) => { cv.classList.toggle('hot', !!this.mapHit(cv, e.clientX, e.clientY)); });
    addEventListener('resize', () => this.invitationOpen && this.fitInvitation());
    tapClose('scroll', () => this.hintOpen && this.onHintClose());
  }
  private mapHit(cv: HTMLCanvasElement, cx: number, cy: number): MapHit | null {
    const r = cv.getBoundingClientRect(), x = ((cx - r.left) * cv.width) / r.width, y = ((cy - r.top) * cv.height) / r.height;
    let best: MapHit | null = null, bd = Infinity;
    for (const h of this.mapHits) {
      const inLabel = x >= h.lx - 10 && x <= h.lx + h.lw + 10 && y >= h.ly - 12 && y <= h.ly + h.lh + 8;
      const d = Math.hypot(x - h.x, y - h.y);
      if ((inLabel || d < 34) && d < bd) { best = h; bd = d; }
    }
    return best;
  }
  /** Posición en pantalla de un lugar del mapa abierto (centro de su rombo). */
  mapPoint(id: string): { x: number; y: number } | null {
    const cv = $<HTMLCanvasElement>('map-canvas'), h = this.mapHits.find((q) => q.id === id);
    if (!h || !this.mapOpen) return null;
    const r = cv.getBoundingClientRect();
    return { x: r.left + (h.x * r.width) / cv.width, y: r.top + (h.y * r.height) / cv.height };
  }
  private openedAt = 0;

  get anyOpen() { return this.hintOpen || this.readerOpen || this.mapOpen || this.searchOpen || this.invitationOpen || this.noticeOpen || this.travelOpen; }

  // ---------------------------------------------------------------- viaje rápido
  travelStart(dest: string) {
    $('travel-dest').textContent = dest; this.travelProgress(0);
    $('travel').classList.add('on'); this.travelOpen = true;
  }
  travelProgress(p: number) { ($('travel-bar').firstElementChild as HTMLElement).style.width = `${Math.round(p * 100)}%`; }
  travelEnd() { $('travel').classList.remove('on'); this.travelOpen = false; }

  // ---------------------------------------------------------------- mazmorra e invitación
  private foundTimer = 0;
  static clock(ms: number) {
    const s = Math.max(0, Math.ceil(ms / 1000)), p = (n: number) => String(n).padStart(2, '0');
    return `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
  }
  /** Cartel grande y pasajero ("You found it!"). */
  showFound(title: string, sub: string) {
    $('found-title').textContent = title; $('found-sub').textContent = sub; $('found').classList.add('open');
    clearTimeout(this.foundTimer); this.foundTimer = window.setTimeout(() => $('found').classList.remove('open'), 5000);
  }
  /** Llave e invitación que lleva el jugador (cardMs = tiempo que le queda, o null). */
  inventory(key: boolean, cardMs: number | null) {
    $('inv-key').classList.toggle('on', key);
    $('inv-card').classList.toggle('on', cardMs !== null);
    if (cardMs !== null) { const t = UI.clock(cardMs); if ($('inv-time').textContent !== t) { $('inv-time').textContent = t; $('invitation-time').textContent = t; } }
  }
  openInvitation() {
    $('invitation-body').textContent = INVITATION.body;
    const lines = $('invitation-lines'); lines.innerHTML = '';
    INVITATION.lines.forEach((l) => { lines.append(l, document.createElement('br')); });
    $('invitation-closing').textContent = INVITATION.closing;
    $('found').classList.remove('open');
    $('invitation').classList.add('open'); this.invitationOpen = true; this.openedAt = performance.now();
    this.fitInvitation();
    document.fonts?.ready.then(() => this.invitationOpen && this.fitInvitation());
  }
  /** 16 pt; si la tarjeta no entra en pantalla, 14 pt y recién después menos interlineado (nunca < 1,15). */
  fitInvitation() {
    const card = document.querySelector<HTMLElement>('#invitation .card')!;
    const over = () => card.scrollHeight > card.clientHeight + 1;
    card.style.setProperty('--inv', '16pt'); card.style.setProperty('--lh', '1.38');
    if (!over()) return;
    card.style.setProperty('--inv', '14pt');
    for (let lh = 1.34; over() && lh >= 1.15; lh -= 0.04) card.style.setProperty('--lh', lh.toFixed(2));
  }
  closeInvitation() { $('invitation').classList.remove('open'); this.invitationOpen = false; this.onClose(); }
  notice(text: string) {
    $('notice-text').textContent = text; $('notice').classList.add('open'); this.noticeOpen = true;
    $('notice-ok').onclick = () => this.closeNotice();
  }
  closeNotice() { $('notice').classList.remove('open'); this.noticeOpen = false; this.onClose(); }

  progress(p: number, text?: string) {
    ($('bar').firstElementChild as HTMLElement).style.width = `${Math.round(p * 100)}%`;
    if (text) $('loading-text').textContent = text;
  }
  showStart() { $('loading').classList.remove('open'); $('loading').classList.add('hidden'); $('start').classList.remove('hidden'); $('start').classList.add('open'); }
  hideStart() { $('start').classList.remove('open'); $('start').classList.add('hidden'); }
  get started() { return $('start').classList.contains('hidden') && $('loading').classList.contains('hidden'); }

  prompt(text: string | null) {
    const el = $('prompt');
    if (text) { if (el.textContent !== text) el.textContent = text; el.classList.add('on'); } else el.classList.remove('on');
  }
  toast(title: string, sub = '') {
    const el = $('toast');
    el.innerHTML = '';
    el.append(title);
    if (sub) { const s = document.createElement('small'); s.textContent = sub; el.append(s); }
    el.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('on'), 4200);
  }
  walkHint(text: string | null) { const el = $('walk'); if (text) { el.textContent = text; el.classList.add('on'); } else el.classList.remove('on'); }
  fade(v: number) { $('fade').style.opacity = String(v); }

  openReader(place: string, title: string, text: string) {
    $('reader-place').textContent = place; $('reader-title').textContent = title; $('reader-text').textContent = text;
    $('reader').classList.add('open'); this.readerOpen = true; this.openedAt = performance.now();
  }
  /** Pergamino volador ya desplegado: su texto en papel nítido (mismo estilo que el lector). */
  openHint(place: string, text: string) {
    $('scroll-place').textContent = place; $('scroll-text').textContent = text; this.hintOpen = true;
  }
  /** cuando el pergamino 3D terminó de desplegarse */
  showHintPage() { if (!this.hintOpen) return; $('scroll').classList.add('open'); this.openedAt = performance.now(); }
  closeHint() { $('scroll').classList.remove('open'); this.hintOpen = false; this.onClose(); }
  closeReader() { $('reader').classList.remove('open'); this.readerOpen = false; this.onClose(); }

  openMap(draw: (c: CanvasRenderingContext2D, w: number, h: number) => MapDrawn) {
    const cv = $<HTMLCanvasElement>('map-canvas');
    const drawn = draw(cv.getContext('2d')!, cv.width, cv.height);
    this.mapHits = drawn.hits;
    $('map').classList.add('open'); this.mapOpen = true; this.openedAt = performance.now();
    // si el mapa no entra en pantalla (celular en horizontal) se abre centrado en el jugador
    const layer = $('map');
    if (layer.scrollHeight > layer.clientHeight + 4) {
      const r = cv.getBoundingClientRect(), y = r.top + layer.scrollTop + (drawn.me.y * r.height) / cv.height;
      layer.scrollTop = Math.max(0, y - layer.clientHeight / 2);
    } else layer.scrollTop = 0;
  }
  closeMap() { $('map').classList.remove('open'); this.mapOpen = false; this.onClose(); }

  openSearch() {
    $('search').classList.add('open'); this.searchOpen = true; this.openedAt = performance.now();
    const input = $<HTMLInputElement>('search-input');
    input.value = ''; this.filter(''); input.focus();
  }
  closeSearch() { $('search').classList.remove('open'); this.searchOpen = false; $<HTMLInputElement>('search-input').blur(); this.onClose(); }

  private filter(q: string) {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    this.shown = this.entries.filter((e) => { const hay = norm(`${e.label} ${e.place}`); return tokens.every((t) => hay.includes(t)); });
    this.sel = 0; this.paint();
  }
  private paint() {
    const ul = $('results');
    ul.innerHTML = '';
    this.shown.forEach((e, i) => {
      const li = document.createElement('li');
      li.dataset.id = e.id;
      if (i === this.sel) li.classList.add('sel');
      const a = document.createElement('span'); a.textContent = e.label;
      const b = document.createElement('small'); b.textContent = e.place;
      li.append(a, b);
      li.addEventListener('click', () => { this.closeSearch(); this.onPick(e); });
      ul.append(li);
    });
    ul.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }
}

export interface MapPlace { id: string; name: string; x: number; z: number; kind: string }
/** Zona tocable de un lugar en el mapa (coordenadas del canvas): rombo en (x, y) y rótulo. */
export interface MapHit { id: string; x: number; y: number; lx: number; ly: number; lw: number; lh: number }
export interface MapDrawn { hits: MapHit[]; me: { x: number; y: number } }

/** Dibuja el mapa del bosque con la forma del Cono Sur. Devuelve las zonas tocables de cada lugar. */
export function drawMap(c: CanvasRenderingContext2D, W: number, H: number, geo: Geo, places: MapPlace[], px: number, pz: number, yaw: number): MapDrawn {
  const hits: MapHit[] = [];
  const b = geo.bounds, pad = 34;
  const s = Math.min((W - pad * 2) / (b.maxX - b.minX), (H - pad * 2) / (b.maxZ - b.minZ));
  const ox = (W - (b.maxX - b.minX) * s) / 2 - b.minX * s, oz = (H - (b.maxZ - b.minZ) * s) / 2 - b.minZ * s;
  const X = (x: number) => x * s + ox, Z = (z: number) => z * s + oz;
  const sea = c.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, '#cfe0d6'); sea.addColorStop(1, '#b7cfd2');
  c.fillStyle = sea; c.fillRect(0, 0, W, H);
  // tierra
  for (const pass of [0, 1]) for (const r of geo.rings) {
    c.beginPath();
    for (let i = 0; i < r.pts.length; i += 2) i ? c.lineTo(X(r.pts[i]), Z(r.pts[i + 1])) : c.moveTo(X(r.pts[i]), Z(r.pts[i + 1]));
    c.closePath();
    if (pass === 0) { c.fillStyle = '#d9cf9a'; c.fill(); c.strokeStyle = '#d9cf9a'; c.lineWidth = 3; c.stroke(); }
    else { c.strokeStyle = 'rgba(90,70,40,0.35)'; c.lineWidth = 0.8; c.stroke(); }
  }
  // cobertura de bosque y cordillera
  const step = 3;
  for (let z = b.minZ; z < b.maxZ; z += step) for (let x = b.minX; x < b.maxX; x += step) {
    if (geo.sample(geo.sdf, x, z) < 1) continue;
    const d = geo.biome(x, z).density;
    const x0 = Math.round(X(x - step / 2)), z0 = Math.round(Z(z - step / 2));
    c.fillStyle = `rgba(52,104,48,${Math.min(0.55, d * 0.36)})`;
    c.fillRect(x0, z0, Math.round(X(x + step / 2)) - x0, Math.round(Z(z + step / 2)) - z0);
  }
  c.strokeStyle = 'rgba(80,60,40,0.8)'; c.lineWidth = 1.8;
  for (let z = b.minZ; z < b.maxZ; z += 7) for (let x = b.minX; x < b.maxX; x += 2) {
    if (geo.sample(geo.sdf, x, z) < 1 || geo.sample(geo.andes, x, z) > 1.2) continue;
    c.beginPath(); c.moveTo(X(x) - 8, Z(z) + 6); c.lineTo(X(x), Z(z) - 8); c.lineTo(X(x) + 8, Z(z) + 6); c.stroke();
    break;
  }
  // ríos
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const r of geo.rivers) {
    c.strokeStyle = '#3f86a8'; c.lineWidth = r.main ? 7 : 3.5;
    c.beginPath();
    for (let i = 0; i < r.n; i++) i ? c.lineTo(X(r.pts[i * 2]), Z(r.pts[i * 2 + 1])) : c.moveTo(X(r.pts[i * 2]), Z(r.pts[i * 2 + 1]));
    c.stroke();
  }
  for (const r of geo.rivers) {
    const m = Math.floor(r.n * (r.main ? 0.72 : 0.3));
    c.font = 'italic 20px Georgia, serif'; c.textAlign = 'left'; c.lineWidth = 4; c.strokeStyle = 'rgba(247,237,214,0.8)';
    c.strokeText(r.name, X(r.pts[m * 2]) + 10, Z(r.pts[m * 2 + 1]) + 22); c.fillStyle = '#2a5f7a'; c.fillText(r.name, X(r.pts[m * 2]) + 10, Z(r.pts[m * 2 + 1]) + 22);
  }
  // lugares
  c.textAlign = 'center';
  for (const p of places) {
    const x = X(p.x), z = Z(p.z);
    c.fillStyle = p.kind === 'sala' ? '#8a2f1c' : '#2f5d2a'; c.strokeStyle = '#fff7e0'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(x, z - 13); c.lineTo(x + 11, z); c.lineTo(x, z + 13); c.lineTo(x - 11, z); c.closePath(); c.fill(); c.stroke();
    c.font = '600 25px Georgia, serif';
    const half = c.measureText(p.name).width / 2 + 8, tx = Math.min(W - half, Math.max(half, x));
    c.lineWidth = 6; c.strokeStyle = 'rgba(247,237,214,0.92)';
    c.strokeText(p.name, tx, z - 20); c.fillStyle = '#3a2a1a'; c.fillText(p.name, tx, z - 20);
    hits.push({ id: p.id, x, y: z, lx: tx - half + 8, ly: z - 42, lw: (half - 8) * 2, lh: 28 });
  }
  // jugador
  c.save(); c.translate(X(px), Z(pz));
  c.fillStyle = 'rgba(192,57,43,0.22)'; c.beginPath(); c.arc(0, 0, 26, 0, Math.PI * 2); c.fill();
  c.rotate(-yaw);
  c.fillStyle = '#c0392b'; c.strokeStyle = '#fff'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(0, -20); c.lineTo(13, 14); c.lineTo(0, 7); c.lineTo(-13, 14); c.closePath(); c.fill(); c.stroke();
  c.restore();
  // norte y escala
  c.fillStyle = '#3a2a1a'; c.font = '600 26px Georgia, serif'; c.textAlign = 'center';
  c.fillText('N', W - 44, 46); c.beginPath(); c.moveTo(W - 44, 54); c.lineTo(W - 35, 80); c.lineTo(W - 53, 80); c.closePath(); c.fill();
  c.strokeStyle = '#3a2a1a'; c.lineWidth = 3; c.beginPath(); c.moveTo(28, H - 30); c.lineTo(28 + 100 * s, H - 30); c.stroke();
  c.textAlign = 'left'; c.font = '20px Georgia, serif'; c.fillText('100 m ≈ 33 s a pie', 28, H - 42);
  return { hits, me: { x: X(px), y: Z(pz) } };
}
