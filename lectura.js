// Busca un código en un fotograma. Primero, la lectura directa de zxing-cpp. Si no sale, localiza las barras,
// las endereza, promedia muchas líneas (quita el ruido) y las afila (quita el desenfoque) antes de volver a intentarlo.
const FORMATOS = ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'Code93', 'ITF', 'Codabar', 'QRCode', 'DataMatrix'];
const DE_BARRAS = FORMATOS.slice(0, 9);
// Lecturas iguales que hacen falta para fiarse. Los EAN llevan cifra de control; Code 39, ITF y Codabar no, y piden más
const VOTOS = { EAN13: 2, UPCA: 2, EAN8: 3, UPCE: 3, Code128: 2, Code93: 2, QRCode: 1, DataMatrix: 1 }, VOTOS_RESTO = 3;
const leer = (img, o) => ZXingWASM.readBarcodes(img, { formats: FORMATOS, tryHarder: true, maxNumberOfSymbols: 1, ...o });

class Lectura {
  constructor() { this.vaciar(); }
  vaciar() { this.votos = new Map(); this.n = 0; }

  // Devuelve el código cuando es seguro; si no, ''. Un código que solo se ve una vez no vale
  async cuadro(img) {
    this.n++;
    for (const [c, v] of this.votos) if (this.n - v.n > 12) this.votos.delete(c); // lo que se vio hace rato ya no cuenta
    const r = await this.intentar(img);
    if (!r) return '';
    const c = normaliza(r.text), v = this.votos.get(c) ?? { t: 0 }; v.t++; v.n = this.n; this.votos.set(c, v);
    const otros = Math.max(0, ...[...this.votos].filter(([x]) => x !== c).map(([, x]) => x.t));
    return v.t >= (VOTOS[r.format] ?? VOTOS_RESTO) && v.t > otros * 2 ? c : '';
  }
  async intentar(img) {
    // En los códigos de caja (ITF) la librería a veces da un trozo por bueno: solo se le cree con 14 cifras y control correcto
    const bueno = l => { const r = l[0]; return r?.isValid && r.text.trim().length >= (VOTOS[r.format] ? 1 : 4) && (r.format !== 'ITF' || caja14(r.text)) ? r : null; };
    let r = bueno(await leer(img)); if (r) return r;
    const gris = aGris(img), zonas = localizar(gris, img.width, img.height).slice(0, 2);
    for (const z of zonas) {
      const p = enderezar(gris, img.width, img.height, z);
      for (const afila of [0, 1, 2]) {
        const t = tira(p, afila);
        if (r = bueno(await leer(t, { formats: DE_BARRAS, tryRotate: false, tryInvert: false, tryDownscale: false }))) return r;
        if (r = leerITF(t)) return r;
      }
    }
    return null;
  }
}

const caja14 = t => /^\d{14}$/.test(t) && [...t].reduce((a, d, i) => a + d * (i % 2 ? 1 : 3), 0) % 10 === 0;

// Lector propio de códigos de caja (ITF): admite poco margen blanco, pero exige el código entero, de borde a borde
const ITF = { '00110': 0, '10001': 1, '01001': 2, '11000': 3, '00101': 4, '10100': 5, '01100': 6, '00011': 7, '10010': 8, '01010': 9 };
function leerITF({ data, width: W, height: H }) {
  const vistos = {};
  for (let f = 0; f < FRANJAS; f++) {
    const y = Math.floor((f + .5) * H / FRANJAS), v = i => data[(y * W + i) * 4], l = []; let p = 0;
    for (let i = 1; i < W; i++) if ((v(i) < 128) !== (v(i - 1) < 128)) { const x = i - 1 + (v(i - 1) - 128) / (v(i - 1) - v(i)); l.push(x - p); p = x; }
    l.push(W - p); if (v(0) < 128) l.unshift(0); if (l.length % 2 === 0) l.push(0); // empieza y acaba en blanco
    const t = unITF(l) || unITF(l.reverse()); if (t) vistos[t] = (vistos[t] ?? 0) + 1;
  }
  const m = Object.entries(vistos).sort((a, b) => b[1] - a[1]);
  return m.length === 1 && (m[0][1] > 1) ? { format: 'ITF', text: m[0][0] } : null; // dos franjas de acuerdo y ninguna en contra
}
function unITF(l) {
  const cifra = q => { const o = [...q].sort((a, b) => a - b); if (o[3] < o[2] * 1.25 || o[4] > o[3] * 1.8 || o[2] > o[0] * 2.2) return undefined; const c = (o[2] + o[3]) / 2; return ITF[q.map(x => x > c ? 1 : 0).join('')]; };
  for (let i = 1; i + 37 < l.length; i += 2) { // inicio (4 finas) + 6 cifras como poco (30) + final (3)
    const n = (l[i] + l[i + 1] + l[i + 2] + l[i + 3]) / 4;
    if (l[i - 1] < n * 3 || Math.max(l[i], l[i + 1], l[i + 2], l[i + 3]) > n * 1.6) continue;
    let k = i + 4, t = '';
    for (; k + 10 < l.length; k += 10) {
      const g = l.slice(k, k + 10), a = cifra(g.filter((_, j) => j % 2 === 0)), b = cifra(g.filter((_, j) => j % 2)); if (a === undefined || b === undefined) break; t += a + '' + b;
    }
    if (t.length < 6 || l[k] < n * 1.4 || l[k + 1] > n * 1.7 || l[k + 2] > n * 1.7 || !(l[k + 3] >= n * 3)) continue;
    if (t.length === 14 && !caja14(t)) continue;
    return t;
  }
  return '';
}

function aGris({ data, width, height }) {
  const g = new Float32Array(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = data[j] * .299 + data[j + 1] * .587 + data[j + 2] * .114;
  return g;
}

// Zonas donde todos los bordes van en la misma dirección, que es lo que distingue a un código de barras
function localizar(g, W, H) {
  const P = 4, w = Math.floor(W / P), h = Math.floor(H / P), T = 6; // imagen a un cuarto, en casillas de 6x6
  const s = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) a += g[(y * P + j) * W + x * P + i]; s[y * w + x] = a; }
  const cw = Math.floor(w / T), ch = Math.floor(h / T), xx = new Float32Array(cw * ch), yy = new Float32Array(cw * ch), xy = new Float32Array(cw * ch);
  // Gradientes a resolución completa: a un cuarto, las barras finas desaparecen
  const Q = P * T;
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    let a = 0, b = 0, c = 0;
    for (let y = Math.max(2, cy * Q); y < Math.min(H - 2, cy * Q + Q); y += 2) for (let x = Math.max(2, cx * Q); x < Math.min(W - 2, cx * Q + Q); x += 2) {
      const i = y * W + x, gx = g[i + 2] - g[i - 2] + g[i + 2 + W] - g[i - 2 + W], gy = g[i + 2 * W] - g[i - 2 * W] + g[i + 1 + 2 * W] - g[i + 1 - 2 * W];
      a += gx * gx; b += gy * gy; c += gx * gy;
    }
    const k = cy * cw + cx; xx[k] = a; yy[k] = b; xy[k] = c;
  }
  // Se suaviza con las vecinas y se mide lo alineados que están los bordes
  const coh = new Float32Array(cw * ch), dir = new Float32Array(cw * ch), ene = new Float32Array(cw * ch); let maxE = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    let a = 0, b = 0, c = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue; const k = Y * cw + X; a += xx[k]; b += yy[k]; c += xy[k]; }
    const k = y * cw + x, t = a + b; ene[k] = t; coh[k] = t ? Math.hypot(a - b, 2 * c) / t : 0; dir[k] = .5 * Math.atan2(2 * c, a - b); maxE = Math.max(maxE, t * coh[k]);
  }
  const visto = new Uint8Array(cw * ch), zonas = [];
  const vale = k => !visto[k] && ene[k] * coh[k] > maxE * .1 && coh[k] > .35, dif = (a, b) => { let d = Math.abs(a - b) % Math.PI; return d > Math.PI / 2 ? Math.PI - d : d; };
  for (let k0 = 0; k0 < cw * ch; k0++) {
    if (!vale(k0)) continue;
    const cola = [k0]; visto[k0] = 1; let sc = 0, ss = 0, E = 0;
    for (let q = 0; q < cola.length; q++) {
      const k = cola[q], x = k % cw, y = k / cw | 0, p = ene[k] * coh[k]; sc += p * Math.cos(2 * dir[k]); ss += p * Math.sin(2 * dir[k]); E += p;
      const media = .5 * Math.atan2(ss, sc);
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j, n = Y * cw + X; if (X < 0 || Y < 0 || X >= cw || Y >= ch || !vale(n) || dif(dir[n], media) > .3) continue; visto[n] = 1; cola.push(n); }
    }
    if (cola.length < 6) continue;
    const a = .5 * Math.atan2(ss, sc), ux = Math.cos(a), uy = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const k of cola) { const x = (k % cw + .5) * Q, y = ((k / cw | 0) + .5) * Q, u = x * ux + y * uy, v = -x * uy + y * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    zonas.push({ a, u0, u1, v0, v1, E: E * Math.min(1, (u1 - u0) / 200) });
  }
  return zonas.sort((x, y) => y.E - x.E);
}

// Recorta la zona ya enderezada: ANCHO muestras a lo largo del código y FRANJAS bandas, cada una con la media de muchas líneas.
// Cada línea se alinea con la anterior, porque en un envase curvo o visto de lado las barras no son del todo paralelas
const ANCHO = 1500, FRANJAS = 5, LINEAS = 13;
function enderezar(g, W, H, z) {
  const margen = Math.max(50, (z.u1 - z.u0) * .16), u0 = z.u0 - margen, paso = (z.u1 - z.u0 + 2 * margen) / ANCHO, ux = Math.cos(z.a), uy = Math.sin(z.a), alto = Math.max(20, z.v1 - z.v0);
  const linea = v => {
    const l = new Float32Array(ANCHO);
    for (let i = 0; i < ANCHO; i++) {
      const u = u0 + i * paso; let x = u * ux - v * uy, y = u * uy + v * ux; x = Math.min(W - 1.01, Math.max(0, x)); y = Math.min(H - 1.01, Math.max(0, y));
      const X = x | 0, Y = y | 0, fx = x - X, fy = y - Y, k = Y * W + X; l[i] = (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fy) + (g[k + W] * (1 - fx) + g[k + W + 1] * fx) * fy;
    }
    return l;
  };
  const bandas = [];
  for (let f = 0; f < FRANJAS; f++) {
    const c = z.v0 + alto * (f + 1) / (FRANJAS + 1), sep = Math.max(1, Math.min(4, alto * .3 / LINEAS)), ref = linea(c), suma = Float32Array.from(ref); let n = 1;
    for (const s of [1, -1]) {
      let d = 0; // desplazamiento acumulado al alejarse de la línea central
      for (let j = 1; j <= LINEAS >> 1; j++) {
        const l = linea(c + s * j * sep); let mejor = Infinity, md = d;
        for (let e = d - 3; e <= d + 3; e++) { let t = 0; for (let i = 60; i < ANCHO - 60; i += 3) { const q = suma[i] / n - l[i + Math.max(-50, Math.min(50, e))]; t += q * q; } if (t < mejor) { mejor = t; md = e; } }
        d = Math.max(-50, Math.min(50, md)); for (let i = 0; i < ANCHO; i++) suma[i] += l[Math.min(ANCHO - 1, Math.max(0, i + d))]; n++;
      }
    }
    for (let i = 0; i < ANCHO; i++) suma[i] /= n;
    bandas.push(suma);
  }
  return { bandas, paso };
}

// Convierte las bandas en una imagen limpia. afila: cuánto desenfoque se intenta deshacer
function tira({ bandas, paso }, afila) {
  const AL = 16, im = new ImageData(ANCHO, AL * FRANJAS);
  bandas.forEach((b, f) => {
    let l = b;
    if (afila) { // resta una versión emborronada; el radio se mide en píxeles de la foto
      const r = Math.max(1, Math.round((afila === 1 ? 2.2 : 3.6) / paso)), m = media(media(l, r), r), k = afila === 1 ? 1.6 : 3.2; l = l.map((v, i) => v + k * (v - m[i]));
      const s = Math.max(1, Math.round(.5 / paso)); l = media(l, s);
    }
    // Estira el contraste por tramos, para que un brillo o una sombra no tapen medio código
    const R = Math.round(ANCHO / 14), lo = extremo(l, R, Math.min), hi = extremo(l, R, Math.max); let g0 = Infinity, g1 = -Infinity; for (const v of l) { g0 = Math.min(g0, v); g1 = Math.max(g1, v); }
    const min = (g1 - g0) * .22;
    for (let i = 0; i < ANCHO; i++) {
      const v = hi[i] - lo[i] < min ? 255 : Math.max(0, Math.min(255, (l[i] - lo[i]) / (hi[i] - lo[i]) * 255));
      for (let y = 0; y < AL; y++) { const k = ((f * AL + y) * ANCHO + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; }
    }
  });
  return im;
}
function media(l, r) { const n = l.length, o = new Float32Array(n); let s = 0; for (let i = -r; i <= r; i++) s += l[Math.max(0, i)]; for (let i = 0; i < n; i++) { o[i] = s / (2 * r + 1); s += l[Math.min(n - 1, i + r + 1)] - l[Math.max(0, i - r)]; } return o; }
function extremo(l, R, f) { // mínimo o máximo de cada tramo, suavizado
  const n = l.length, B = 10, m = Math.ceil(n / B), b = new Float32Array(m).fill(f === Math.min ? Infinity : -Infinity); for (let i = 0; i < n; i++) b[i / B | 0] = f(b[i / B | 0], l[i]);
  const k = Math.ceil(R / B), c = b.map((_, i) => { let v = b[i]; for (let j = Math.max(0, i - k); j <= Math.min(m - 1, i + k); j++) v = f(v, b[j]); return v; }), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = c[i / B | 0]; return media(o, R);
}
