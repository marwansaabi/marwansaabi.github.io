// "Outline it yourself": the visitor picks a darkness threshold, then compares the result
// with an expert's outline and with the two methods from the melanoma project.
import { LESION } from './data.js';

const { w: W, h: H } = LESION;
const CELLS = W * H;

const TEXT = {
  en: {
    count: (n, of) => `Lesion ${n} of ${of}`,
    you: 'You', unet: 'Neural network', classical: 'Classical method',
    win: 'You beat both of my methods.', half: 'You beat the classical method, not the neural network.', lose: 'Both of my methods beat you.', tie: 'A tie.',
    legend: '<i class="key key-missed"></i>Missed <i class="key key-extra"></i>Extra',
    intro: 'Keep scrolling: the pieces that rise are the neural network\'s outline.',
    scale: 'Overlap with the expert\'s outline (IoU). 1 is a perfect match.'
  },
  es: {
    count: (n, of) => `Lesión ${n} de ${of}`,
    you: 'Tú', unet: 'Red neuronal', classical: 'Método clásico',
    win: 'Has ganado a mis dos métodos.', half: 'Has ganado al método clásico, pero no a la red neuronal.', lose: 'Mis dos métodos te ganan.', tie: 'Empate.',
    legend: '<i class="key key-missed"></i>Te faltó <i class="key key-extra"></i>Te sobró',
    intro: 'Sigue bajando: las piezas que se elevan son el contorno de la red neuronal.',
    scale: 'Coincidencia con el contorno del experto (IoU). 1 es coincidir del todo.'
  },
  gl: {
    count: (n, of) => `Lesión ${n} de ${of}`,
    you: 'Ti', unet: 'Rede neuronal', classical: 'Método clásico',
    win: 'Gañaches aos meus dous métodos.', half: 'Gañaches ao método clásico, pero non á rede neuronal.', lose: 'Os meus dous métodos gáñanche.', tie: 'Empate.',
    legend: '<i class="key key-missed"></i>Faltouche <i class="key key-extra"></i>Sobrouche',
    intro: 'Segue baixando: as pezas que se elevan son o contorno da rede neuronal.',
    scale: 'Coincidencia co contorno do experto (IoU). 1 é coincidir de todo.'
  }
};

const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const bits = b64 => { const b = bytes(b64); return Uint8Array.from({ length: CELLS }, (_, i) => b[i >> 3] >> (7 - i % 8) & 1); };

export function decodeLesion(raw) {
  const rgb = bytes(raw.rgb);
  const gray = Float32Array.from({ length: CELLS }, (_, i) => 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2]);
  return { rgb, gray, expert: bits(raw.expert), classical: bits(raw.classical), unet: bits(raw.unet) };
}

export function iou(a, b) {
  let both = 0, any = 0;
  for (let i = 0; i < CELLS; i++) { both += a[i] & b[i]; any += a[i] | b[i]; }
  return any ? both / any : 0;
}

// Dark corners and hairs also pass the threshold, so only the most central patch is kept.
export function outline(gray, threshold) {
  const label = new Int16Array(CELLS), out = new Uint8Array(CELLS);
  let best = 0, bestWeight = 0, labels = 0;
  for (let start = 0; start < CELLS; start++) {
    if (label[start] || gray[start] >= threshold) continue;
    const id = ++labels, stack = [start];
    let weight = 0;
    label[start] = id;
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i - x) / W;
      weight += Math.exp(-(((x - W / 2) / (W / 4)) ** 2 + ((y - H / 2) / (H / 4)) ** 2));
      for (const j of [x > 0 && i - 1, x < W - 1 && i + 1, y > 0 && i - W, y < H - 1 && i + W]) {
        if (j !== false && !label[j] && gray[j] < threshold) { label[j] = id; stack.push(j); }
      }
    }
    if (weight > bestWeight) { bestWeight = weight; best = id; }
  }
  if (best) for (let i = 0; i < CELLS; i++) out[i] = label[i] === best ? 1 : 0;
  return out;
}

export function startLesionTool(root, scene) {
  const slider = root.querySelector('input'), compare = root.querySelector('[data-compare]'), next = root.querySelector('[data-next]');
  const result = root.querySelector('.tool-result'), count = root.querySelector('.tool-count');
  const START = 30;
  let all = [LESION], index = 0, lesion = decodeLesion(LESION), mine = null, scores = null;
  const total = 6;
  const text = () => TEXT[document.documentElement.lang] || TEXT.en;
  const range = () => { let lo = 255, hi = 0; for (const g of lesion.gray) { lo = Math.min(lo, g); hi = Math.max(hi, g); } return [lo, hi]; };

  function render() {
    const t = text();
    count.textContent = t.count(index + 1, total);
    compare.disabled = !mine;
    root.classList.toggle('compared', !!scores);
    if (!scores) { result.textContent = mine ? '' : t.intro; return; }
    const [you, unet, classical] = scores.map(s => s.toFixed(2));
    const verdict = you === unet || you === classical ? t.tie : you > unet && you > classical ? t.win : you > classical ? t.half : t.lose;
    result.innerHTML = `<strong>${verdict}</strong> <span class="num">${t.you} ${you}. ${t.unet} ${unet}. ${t.classical} ${classical}.</span><span class="tool-legend">${t.legend}</span><small>${t.scale}</small>`;
  }

  function update() {
    const [lo, hi] = range();
    mine = outline(lesion.gray, lo + (hi - lo) * slider.value / 100);
    scores = null;
    scene.showLesion(lesion, mine);
    render();
  }

  slider.addEventListener('input', update);
  compare.addEventListener('click', () => {
    scores = [mine, lesion.unet, lesion.classical].map(m => iou(m, lesion.expert));
    scene.showLesion(lesion, mine, lesion.expert);
    render();
  });
  next.addEventListener('click', async () => {
    next.disabled = true;
    try {
      if (all.length === 1) all = [LESION, ...(await import('./lesions.js')).LESIONS];
      index = (index + 1) % all.length;
      lesion = decodeLesion(all[index]);
      slider.value = START;
      update();
    } finally { next.disabled = false; }
  });
  document.addEventListener('languagechange', render);
  slider.value = START;
  render();
}
