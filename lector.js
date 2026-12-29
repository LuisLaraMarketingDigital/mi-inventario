// Cámara. Cada fotograma se lo pasa a lectura.js, que lo lee dentro del móvil, sin internet.
let estadoLector = 'preparando el lector';
ZXingWASM.prepareZXingModule({ overrides: { locateFile: f => f }, fireImmediately: true }).then(() => estadoLector = 'lector listo').catch(e => { estadoLector = 'el lector no arranca'; console.error(e); aviso('El lector no ha podido arrancar. Cierra la app y vuelve a abrirla'); });
let flujo = null, leyendo = false, turno = 0, ultimo = { c: '', t: 0 }, zoom = 1;
const lectura = new Lectura();
const lienzo = document.createElement('canvas'), ctx = lienzo.getContext('2d', { willReadFrequently: true });

// UPC-A (12 cifras) es un EAN-13 con un cero delante: así el mismo producto no sale dos veces
const normaliza = t => { t = String(t).replace(/[\u0000-\u001f]/g, '').trim(); if (/^[\d\s-]+$/.test(t)) t = t.replace(/[\s-]/g, ''); return /^\d{12}$/.test(t) && eanValido('0' + t) ? '0' + t : t.slice(0, 60); };

async function encender() {
  const n = ++turno; apagarFlujo();
  try {
    const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (n !== turno || vista !== 'camara') return f.getTracks().forEach(t => t.stop());
    flujo = f; const v = $('#video'); v.srcObject = f; await v.play().catch(() => { });
    const p = f.getVideoTracks()[0], cap = p.getCapabilities?.() ?? {};
    if (cap.focusMode?.includes('continuous')) p.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
    if (cap.torch && $('#luz')) $('#luz').hidden = false;
    if (cap.zoom?.max >= 2 && $('#zoom')) { $('#zoom').hidden = false; if (zoom > 1) ponZoom(); }
    if ($('#modal').hidden) leyendo = true;
    bucle(n);
  } catch (e) {
    if (n !== turno || vista !== 'camara') return;
    $('#guia').innerHTML = e.name === 'NotAllowedError' ? (enApp ? 'La app no tiene permiso para usar la cámara. Actívalo en Ajustes del móvil, o escribe el código a mano.' : 'La cámara no tiene permiso. Si acabas de permitirla, sal y vuelve a entrar. En iPhone hay que abrir esta página en Safari. También puedes usar «Leer una foto».') : 'No encuentro la cámara. Puedes escribir el código a mano.';
    $('.marco').hidden = true;
  }
}
function apagarFlujo() { flujo?.getTracks().forEach(t => t.stop()); flujo = null; leyendo = false; }
function apagar() { turno++; apagarFlujo(); }
function pausar() { leyendo = false; }
function seguir() { if (vista !== 'camara') return; ultimo.t = performance.now(); lectura.vaciar(); if (flujo) leyendo = true; else encender(); }

async function bucle(n) {
  while (n === turno) {
    await new Promise(r => setTimeout(r, 40));
    const v = $('#video'); if (!leyendo || document.hidden || !v?.videoWidth) continue;
    // Solo se mira la parte del centro, la que enseña el marco
    const lado = Math.min(v.videoWidth, v.videoHeight), an = Math.min(v.videoWidth, lado * 1.1), al = Math.min(v.videoHeight, lado * .75), k = Math.min(1, 1100 / an);
    lienzo.width = Math.round(an * k); lienzo.height = Math.round(al * k); ctx.drawImage(v, (v.videoWidth - an) / 2, (v.videoHeight - al) / 2, an, al, 0, 0, lienzo.width, lienzo.height);
    let c = '';
    try { c = await lectura.cuadro(ctx.getImageData(0, 0, lienzo.width, lienzo.height)); } catch (e) { console.error(e); }
    if (n !== turno || !leyendo) continue;
    const ahora = performance.now();
    if (!c) { if (ahora - ultimo.t > 1200) ultimo.c = ''; continue; }
    if (c === ultimo.c) { ultimo.t = ahora; continue; } // el que se acaba de guardar sigue delante: hay que apartarlo antes de volver a leerlo
    leyendo = false; ultimo = { c, t: ahora }; pita(); vibra(60); ficha({ codigo: c });
  }
}
// Lee el código de una foto (versión web): sirve cuando el iPhone no deja usar la cámara en directo
async function leerFoto(f) {
  pausar(); aviso('Leyendo la foto…'); let c = '';
  try {
    const u = URL.createObjectURL(f), im = new Image(); im.src = u; await im.decode(); URL.revokeObjectURL(u);
    const l = document.createElement('canvas'), x = l.getContext('2d', { willReadFrequently: true }), votos = {};
    for (const [parte, max] of [[1, 1600], [.6, 1300], [1, 1000], [.6, 900], [.35, 1000]]) { // la foto entera y su centro, a varios tamaños
      const w = im.naturalWidth * parte, h = im.naturalHeight * parte, k = Math.min(1, max / Math.max(w, h)); l.width = Math.round(w * k); l.height = Math.round(h * k);
      x.drawImage(im, (im.naturalWidth - w) / 2, (im.naturalHeight - h) / 2, w, h, 0, 0, l.width, l.height);
      const r = await lectura.intentar(x.getImageData(0, 0, l.width, l.height)); if (!r) continue;
      const t = normaliza(r.text); votos[t] = (votos[t] ?? 0) + 1; if (votos[t] > 1 || (VOTOS[r.format] ?? 9) < 3) { c = t; break; }
    }
  } catch (e) { console.error(e); }
  if (vista !== 'camara') return;
  if (!c) { aviso('No veo el código en esa foto. Prueba más cerca y con luz'); return flujo && seguir(); }
  $('#aviso').className = ''; pita(); ultimo = { c, t: performance.now() }; ficha({ codigo: c });
}
// Acercar ayuda con códigos pequeños: el móvil enfoca mejor desde un poco más lejos
async function ponZoom() { try { await flujo.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom }] }); } catch { } if ($('#zoom')) $('#zoom').textContent = zoom + '×'; }
function cambiaZoom() { zoom = zoom === 1 ? 2 : zoom === 2 ? 3 : 1; const m = flujo?.getVideoTracks()[0].getCapabilities?.().zoom?.max ?? 1; if (zoom > m) zoom = 1; ponZoom(); }
async function cambiaLuz() {
  const b = $('#luz'), si = b.getAttribute('aria-pressed') !== 'true';
  try { await flujo.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: si }] }); b.setAttribute('aria-pressed', si); } catch { aviso('No se ha podido encender la linterna'); }
}
let audio;
function pita() {
  try {
    audio ??= new AudioContext(); audio.resume(); const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.frequency.value = 1250; g.gain.setValueAtTime(.2, t); g.gain.exponentialRampToValueAtTime(.001, t + .13); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .13);
  } catch { }
}
// Al salir de la app se suelta la cámara, y al volver se enciende otra vez
document.addEventListener('visibilitychange', () => { if (vista !== 'camara') return; if (document.hidden) apagar(); else if (!flujo) encender(); });
