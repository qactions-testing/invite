// Pergamino volador: un único pergamino de HTML animado en 3D (CSS). Aparece enrollado como a un metro,
// gira en el aire, se desenrolla y se acerca hasta quedar listo para leer; ese mismo pergamino es el cuadro
// final (texto real, nítido) y se puede cerrar en cualquier momento: se enrolla y se va volando.
// La animación la avanza el bucle del juego (update), así es igual en los tests con step().

const OPEN = 1.9, CLOSE = 0.6; // duración de cada animación (s)
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const seg = (t: number, a: number, b: number) => ease((t - a) / (b - a));

export type ScrollPhase = 'abriendo' | 'abierto' | 'cerrando' | null;

export class ScrollAnim {
  phase: ScrollPhase = null;
  private t = 0;
  private layer = document.getElementById('scroll')!;
  private obj = document.getElementById('scroll-obj')!;
  private from = { open: 1, s: 1, spin: 0 };

  open() {
    this.phase = 'abriendo'; this.t = 0;
    this.layer.classList.remove('closing'); this.layer.classList.add('open');
    this.update(0);
  }
  close() {
    if (this.phase !== 'abriendo' && this.phase !== 'abierto') return;
    // si se cierra a mitad de la apertura, se enrolla desde donde iba
    this.from = this.cur(); this.phase = 'cerrando'; this.t = 0;
    this.layer.classList.add('closing');
  }
  private cur() {
    if (this.phase === 'abierto') return { open: 1, s: 1, spin: 0 };
    const t = this.t;
    return { open: seg(t, 0.35, 1.35), s: 0.3 * seg(t, 0, 0.3) + 0.7 * seg(t, 1.0, OPEN), spin: 540 * (1 - seg(t, 0, 1.25)) };
  }

  update(dt: number) {
    if (!this.phase) return;
    this.t += dt;
    let open = 1, s = 1, spin = 0, lift = 0, bg = 1, alpha = 1, sway = 0;
    if (this.phase === 'abriendo') {
      ({ open, s, spin } = this.cur());
      bg = seg(this.t, 0, 0.6);
      if (this.t >= OPEN) { this.phase = 'abierto'; this.t = 0; open = 1; s = 1; spin = 0; }
    } else if (this.phase === 'abierto') {
      sway = Math.sin(this.t * 1.3) * 1.2; // un vaivén leve, como suspendido en el aire
    } else {
      const t = this.t, f = this.from;
      open = f.open * (1 - seg(t, 0, 0.3)); // se enrolla
      spin = f.spin + 270 * seg(t, 0.15, CLOSE);
      s = f.s * (1 - 0.6 * seg(t, 0.2, CLOSE)); lift = -55 * seg(t, 0.25, CLOSE); // y se va volando hacia arriba
      alpha = 1 - seg(t, 0.4, CLOSE); bg = 1 - seg(t, 0, 0.4);
      if (t >= CLOSE) { this.phase = null; this.layer.classList.remove('open', 'closing'); return; }
    }
    const st = this.obj.style;
    st.setProperty('--open', open.toFixed(4));
    st.transform = `translateY(${lift.toFixed(2)}vh) scale(${Math.max(0.001, s).toFixed(4)}) rotateY(${(spin + sway).toFixed(2)}deg) rotateX(${(sway * 0.4).toFixed(2)}deg)`;
    st.opacity = alpha.toFixed(3);
    this.layer.style.setProperty('--bg', bg.toFixed(3));
  }
}
