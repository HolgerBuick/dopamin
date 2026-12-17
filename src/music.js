// The music: a small synthesizer and step sequencer, all made in code. It is adaptive: the same song gets more
// layers as the run gets hotter (drums → bass → pads → arpeggio → lead), overdrive opens the filters, a boss
// switches to a darker progression, and pause / level-up / death muffle it. Every run starts a new song
// (another key, progression, arpeggio and hook).
//
// createMusic(ac, out) → { schedule(until), set(mode, intensity, opts), pulse(now) }
//   mode: 'off' | 'menu' | 'run' | 'dying'; opts: { od, boss, muffle (0..1) }

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Chord progressions in a minor key: [root offset, quality] per bar (m = minor, M = major, d = dark/sus).
const PROGRESSIONS = [
  [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],   // i  VI III VII
  [[0, 'm'], [5, 'm'], [8, 'M'], [7, 'M']],    // i  iv VI  V
  [[8, 'M'], [10, 'M'], [0, 'm'], [0, 'm']],   // VI VII i  i
  [[0, 'm'], [10, 'M'], [8, 'M'], [10, 'M']],  // i  VII VI VII
];
const BOSS_PROG = [[0, 'm'], [1, 'M'], [0, 'm'], [10, 'd']]; // phrygian: menacing half-step
const MENU_PROG = [[0, 'm'], [8, 'M'], [5, 'm'], [7, 'd']];
const QUAL = { m: [0, 3, 7, 10], M: [0, 4, 7, 11], d: [0, 5, 7, 10] };
const KEYS = [0, 3, -2, 5, 2];                 // transpositions of A minor: A, C, G, D, B
const ARPS = [
  [0, 1, 2, 3, 4, 3, 2, 1],
  [0, 2, 1, 3, 2, 4, 3, 5],
  [0, 1, 2, 4, 0, 1, 2, 5],
  [4, 2, 3, 1, 2, 0, 1, 3],
];
// lead rhythms over two bars (1 = note); the pitches follow the chord, so the hook always fits
const HOOKS = [
  '1001001010100010' + '1001001010001000',
  '1010001010100100' + '1010001000101010',
  '1000101000101001' + '1000101010000000',
];

export function createMusic(ac, out) {
  // ---- the mixer: drums go straight out; bass, pads and synths pump with the kick (side-chain) ----
  const muffle = ac.createBiquadFilter();
  muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.Q.value = 0.7;
  const level = ac.createGain();
  level.gain.value = 1;
  muffle.connect(level); level.connect(out);
  const duck = ac.createGain();
  duck.connect(muffle);

  // reverb from a decaying noise impulse
  const reverb = ac.createConvolver();
  const len = Math.floor(ac.sampleRate * 1.5), ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  reverb.buffer = ir;
  const revIn = ac.createGain(), revOut = ac.createGain();
  revIn.gain.value = 1; revOut.gain.value = 0.35;
  revIn.connect(reverb); reverb.connect(revOut); revOut.connect(muffle);

  // echo (dotted eighths) with a darker repeat each time
  const delay = ac.createDelay(2), fb = ac.createGain(), dlyTone = ac.createBiquadFilter(), dlyIn = ac.createGain(), dlyOut = ac.createGain();
  dlyTone.type = 'lowpass'; dlyTone.frequency.value = 2600;
  fb.gain.value = 0.38; dlyOut.gain.value = 0.45;
  const delay2 = ac.createDelay(2), panL = ac.createStereoPanner(), panR = ac.createStereoPanner();
  panL.pan.value = -0.7; panR.pan.value = 0.7;
  // ping-pong: the echo alternates left and right
  dlyIn.connect(delay); delay.connect(dlyTone); dlyTone.connect(panL); dlyTone.connect(delay2); delay2.connect(panR);
  delay2.connect(fb); fb.connect(delay);
  panL.connect(dlyOut); panR.connect(dlyOut); dlyOut.connect(duck);
  dlyOut.connect(revIn);

  // Noise, made once: plain (risers, crashes), bright (hats: high-passed) and mid (claps: band-passed). Pre-filtered
  // buffers save a filter per drum hit.
  const noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), hatBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), clapBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  {
    const d = noiseBuf.getChannelData(0), h = hatBuf.getChannelData(0), c = clapBuf.getChannelData(0);
    let p1 = 0, p2 = 0, lo = 0, lo2 = 0;
    for (let i = 0; i < d.length; i++) {
      const x = Math.random() * 2 - 1;
      d[i] = x;
      h[i] = (x - 2 * p1 + p2) * 0.45; p2 = p1; p1 = x;          // second difference: only the hiss stays
      lo += 0.3 * (x - lo); lo2 += 0.05 * (lo - lo2); c[i] = (lo - lo2) * 2.2; // band around 1–2 kHz
    }
  }

  // ---- state ----
  const st = { mode: 'off', intensity: 1, od: false, boss: false, muffle: 0, muffleF: 18000, step: 0, next: ac.currentTime + 0.05, bpm: 120, kicks: [] };
  let song = newSong(0), songN = 0;

  function newSong(n) {
    const r = (k) => Math.floor(Math.random() * k);
    // the hook's pitches move in small steps up and down (chord tones over two octaves), which sings better
    let d = 2;
    const hookDeg = Array.from({ length: 32 }, () => (d = Math.max(0, Math.min(6, d + r(5) - 2))));
    return { key: KEYS[n % KEYS.length], prog: PROGRESSIONS[n % PROGRESSIONS.length], arp: ARPS[r(ARPS.length)], hook: HOOKS[r(HOOKS.length)], hookDeg };
  }

  // ---- routes: an instrument plays into a fixed bus that already has its pan and echo/reverb sends, so a note
  // needs only its own oscillators, filter and envelope (cheap enough for phones) ----
  function bus(dest, { rev = 0, dly = 0, pan = 0 } = {}) {
    const g = ac.createGain();
    let o = g;
    if (pan) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); o = p; }
    o.connect(dest);
    if (rev) { const r = ac.createGain(); r.gain.value = rev; o.connect(r); r.connect(revIn); }
    if (dly) { const d = ac.createGain(); d.gain.value = dly; o.connect(d); d.connect(dlyIn); }
    return g;
  }
  const B = {
    bass: bus(duck, { pan: 0 }),
    pad: [bus(duck, { rev: 0.4, pan: -0.7 }), bus(duck, { rev: 0.4 }), bus(duck, { rev: 0.4, pan: 0.7 })],
    mpad: [bus(duck, { rev: 0.6, pan: -0.5 }), bus(duck, { rev: 0.6, pan: 0.5 })],
    arp: [bus(duck, { dly: 0.5, pan: -0.35 }), bus(duck, { dly: 0.5, pan: 0.35 })],
    marp: [bus(duck, { dly: 0.7, rev: 0.3, pan: -0.3 }), bus(duck, { dly: 0.7, rev: 0.3, pan: 0.3 })],
    lead: [bus(duck, { rev: 0.35, dly: 0.35, pan: -0.3 }), bus(duck, { rev: 0.35, dly: 0.35, pan: 0.3 })],
    hat: bus(muffle, { pan: 0.25 }), ohat: bus(muffle, { pan: -0.2 }),
    clap: bus(muffle, { rev: 0.6 }), rim: bus(muffle, { rev: 0.4 }), crash: bus(muffle, { rev: 0.5 }),
  };

  // The bass plays sixteenths: one voice that keeps running (two detuned saws and a sub sine) whose pitch,
  // filter and volume are moved for each note – far cheaper than new oscillators every step.
  const bassF = ac.createBiquadFilter(), bassG = ac.createGain(), bassOsc = [];
  bassF.type = 'lowpass'; bassG.gain.value = 0.0001;
  bassF.connect(bassG); bassG.connect(B.bass);
  for (const [type, dt, mul, lvl] of [['sawtooth', -7, 1, 0.7], ['sawtooth', 7, 1, 0.7], ['sine', 0, 0.5, 0.75]]) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.detune.value = dt; g.gain.value = lvl;
    o.connect(g); g.connect(bassF); o.start();
    bassOsc.push([o, mul]);
  }
  function bass(t, f, dur, { vol, cut, cutEnd, q }) {
    for (const [o, mul] of bassOsc) o.frequency.setValueAtTime(f * mul, t);
    bassF.Q.setValueAtTime(q, t);
    bassF.frequency.setValueAtTime(freqOk(cut), t);
    bassF.frequency.exponentialRampToValueAtTime(freqOk(cutEnd), t + dur);
    env(bassG, t, vol, 0.004, dur);
  }

  // Waves with only a few overtones: they sound already filtered, so short notes need no filter node.
  function wave(n, amp) {
    const re = new Float32Array(n + 1), im = new Float32Array(n + 1);
    for (let k = 1; k <= n; k++) im[k] = amp(k);
    return ac.createPeriodicWave(re, im);
  }
  const W = {
    soft: wave(9, (k) => (k % 2 ? 1 / k : 0) * Math.pow(0.8, k)),     // a soft square: the arpeggio
    bright: wave(15, (k) => (k % 2 ? 1 / k : 0.25 / k)),              // a brighter one for the hot parts
    lead: wave(12, (k) => Math.pow(0.85, k) / k),                     // a mellow saw
  };

  // ---- instruments ----
  // An unfiltered note in a custom wave (arpeggio, lead): oscillators → envelope → bus.
  function pluck(t, f, dur, { wave: w, vol, detune = [0], dest, attack = 0.004 }) {
    const g = ac.createGain();
    env(g, t, vol / Math.sqrt(detune.length), attack, dur);
    g.connect(dest);
    for (const dt of detune) {
      const o = ac.createOscillator();
      o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = dt;
      o.connect(g); o.start(t); o.stop(t + dur + 0.05);
    }
  }
  function env(g, t, vol, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  const freqOk = (f) => Math.min(ac.sampleRate / 2 - 100, Math.max(30, f));
  // Oscillators (one per detune, in cents) → lowpass with its own sweep → envelope → bus. With several buses
  // (e.g. left, middle, right) the voices are spread over them, one filter and envelope per bus.
  // A filter sweep (cutEnd) costs more than a fixed filter, so only long notes use one.
  function synth(t, f, dur, { type = 'sawtooth', vol = 0.1, detune = [0], cut = 2000, cutEnd = cut, q = 1, attack = 0.005, dest = B.bass }) {
    const dests = Array.isArray(dest) ? dest : [dest], per = Math.ceil(detune.length / dests.length);
    const fls = dests.map((d) => {
      const fl = ac.createBiquadFilter(), g = ac.createGain();
      fl.type = 'lowpass'; fl.Q.value = q;
      if (cutEnd === cut) fl.frequency.value = freqOk(cut);
      else { fl.frequency.setValueAtTime(freqOk(cut), t); fl.frequency.exponentialRampToValueAtTime(freqOk(cutEnd), t + dur); }
      env(g, t, vol / Math.sqrt(per), attack, dur);
      fl.connect(g); g.connect(d);
      return fl;
    });
    detune.forEach((dt, k) => {
      const o = ac.createOscillator();
      o.type = type; o.frequency.value = f; o.detune.value = dt;
      o.connect(fls[k % fls.length]); o.start(t); o.stop(t + dur + 0.05);
    });
  }
  // a short burst of a pre-filtered buffer: no filter node at all
  function burstOf(buf, t, dur, vol, dest, attack = 0.002) {
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = buf;
    env(g, t, vol, attack, dur);
    s.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.7); s.stop(t + dur + 0.02);
  }
  function noise(t, dur, { vol = 0.1, type = 'highpass', freq = 6000, to, q = 0.8, attack = 0.002, dest = muffle }) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freqOk(freq), t);
    if (to) f.frequency.exponentialRampToValueAtTime(freqOk(to), t + dur);
    env(g, t, vol, attack, dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  function kick(t, vol = 0.42) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
    env(g, t, vol, 0.002, 0.3);
    o.connect(g); g.connect(muffle); o.start(t); o.stop(t + 0.35);
    // the knock, audible on small phone speakers
    const k = ac.createOscillator(), kg = ac.createGain();
    k.type = 'triangle'; k.frequency.setValueAtTime(320, t); k.frequency.exponentialRampToValueAtTime(140, t + 0.05);
    env(kg, t, 0.45 * vol, 0.001, 0.07); k.connect(kg); kg.connect(muffle); k.start(t); k.stop(t + 0.1);
    // side-chain: everything on `duck` dips and swells back – the pumping feel
    const len = (60 / st.bpm) * 0.9;
    duck.gain.cancelScheduledValues(t);
    duck.gain.setValueAtTime(0.4, t);
    duck.gain.linearRampToValueAtTime(1, t + len);
    st.kicks.push(t);
    if (st.kicks.length > 8) st.kicks.shift();
  }
  // three quick slaps and a tail, all from one noise source
  function clap(t, vol = 0.32) {
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = clapBuf;
    g.gain.setValueAtTime(0.0001, t);
    for (let k = 0; k < 3; k++) { g.gain.setValueAtTime(vol * 0.8, t + k * 0.011); g.gain.exponentialRampToValueAtTime(vol * 0.12, t + k * 0.011 + 0.009); }
    g.gain.setValueAtTime(vol, t + 0.033);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    s.connect(g); g.connect(B.clap);
    s.start(t, Math.random() * 0.6); s.stop(t + 0.3);
  }
  const hat = (t, vol = 0.08, open = false) => burstOf(hatBuf, t, open ? 0.2 : 0.035, vol, open ? B.ohat : B.hat);
  const crash = (t) => noise(t, 1.8, { vol: 0.12, freq: 4500, dest: B.crash });
  function riser(t, dur) {
    noise(t, dur, { vol: 0.13, type: 'bandpass', freq: 300, to: 7000, q: 2.5, attack: dur * 0.9 });
  }

  // ---- what plays when ----
  const chordAt = (prog, bar) => prog[bar % prog.length];
  function tones(prog, bar) { const [r, q] = chordAt(prog, bar); return QUAL[q].map((x) => r + x); }

  function playStep(s, t, len) {
    const mode = st.mode;
    if (mode === 'off') return;
    const i = s % 16, bar = Math.floor(s / 16);
    const menu = mode === 'menu';
    const prog = menu ? MENU_PROG : st.boss ? BOSS_PROG : song.prog;
    const key = menu ? 0 : song.key, ch = tones(prog, bar), root = ch[0] + key;
    const heat = menu ? 0 : st.od ? 9 : st.intensity + (st.boss ? 0.6 : 0);
    const bright = menu ? 1300 : 1100 + heat * 600 + (st.od ? 2500 : 0);

    if (menu) {
      // calm: soft beat, warm pads, a slow echoing arpeggio
      if (i === 0 || i === 10) kick(t, 0.3);
      if (i === 4 || i === 12) burstOf(clapBuf, t, 0.08, 0.07, B.rim);
      if (i % 4 === 2) hat(t, 0.02);
      if (i === 0) {
        for (const n of ch) synth(t, midi(57 + key + n), len * 16 * 1.1, { vol: 0.1, detune: [-10, 10], dest: B.mpad, cut: 900, cutEnd: 1600, attack: 0.6 });
        synth(t, midi(45 + root), len * 16, { type: 'triangle', vol: 0.09, cut: 600, attack: 0.05 });
      }
      if (i % 4 === 0 || i % 4 === 3) {
        const n = ch[song.arp[(s >> 1) % 8] % 4] + 12 * Math.floor(song.arp[(s >> 1) % 8] / 4);
        pluck(t, midi(69 + key + n), len * 2, { wave: W.soft, vol: 0.07, dest: B.marp[(s >> 1) % 2] });
      }
      return;
    }

    // run: 16-bar cycles; the last two bars of a cycle drop the kick and build up again (not in a boss fight)
    const cyc = bar % 16, build = !st.boss && heat >= 1.6 && cyc >= 14;
    if (cyc === 0 && i === 0 && heat >= 1.3) crash(t);
    if (build && cyc === 14 && i === 0) riser(t, len * 32);

    if (i % 4 === 0 && !build) kick(t);
    if (build && cyc === 15 && i >= 8) { if (i % 2 === 0 || i >= 12) clap(t, 0.06 + (i - 8) * 0.02); }
    if (heat >= 1.3 && (i === 4 || i === 12)) clap(t);
    // hats: eighths, then sixteenths with an open hat on the offbeat
    if (i % 4 === 2) hat(t, 0.1, heat >= 2.1);
    else if (i % 2 === 1 && heat >= 1.15) hat(t, 0.05);
    else if (heat >= 2.1) hat(t, 0.035);
    // fill at the end of every 8 bars
    if (bar % 8 === 7 && i >= 13 && heat >= 1.6 && !build) clap(t, 0.1);

    // bass: offbeat at first, rolling sixteenths later (never on the kick)
    const roll = heat >= 1.3;
    if ((roll && i % 4 !== 0) || i % 4 === 2) {
      const f = midi(33 + root + (st.boss && i % 8 === 6 ? 1 : 0));
      bass(t, f * 2, len * 0.95, { vol: st.boss ? 0.15 : 0.12, cut: 500 + heat * 260, cutEnd: 160, q: st.boss ? 7 : 4 });
    }
    // pads: a wide chord each bar
    if (i === 0 && heat >= 1.25) {
      for (const n of ch.slice(0, 3)) synth(t, midi(57 + key + n), len * 16 * 1.02, { vol: 0.12, detune: [-14, 0, 14], dest: B.pad, cut: bright * 0.7, cutEnd: bright, attack: 0.08 });
    }
    // arpeggio over the chord, two octaves: quarters at first, then eighths, then sixteenths
    if (i % 4 === 0 || (heat >= 1.6 && i % 2 === 0) || heat >= 2.4 || st.od) {
      const k = song.arp[(st.od ? s : s >> 1) % 8], n = ch[k % 4] + 12 * Math.floor(k / 4);
      pluck(t, midi(69 + key + n), len * 1.4, { wave: heat >= 2.4 ? W.bright : W.soft, vol: 0.08, dest: B.arp[s % 2] });
    }
    // the lead hook (follows the chords)
    const lead = st.od || heat >= 2.1;
    const hs = (bar % 2) * 16 + i;
    if (lead && song.hook[hs] === '1') {
      const d = song.hookDeg[hs], n = ch[d % 4] + 12 * Math.floor(d / 4);
      let dur = len;
      for (let k = hs + 1; k < 32 && song.hook[k] !== '1'; k++) dur += len;
      pluck(t, midi(64 + key + n), Math.min(dur, len * 4), { wave: W.lead, vol: 0.1, detune: [-8, 8], dest: B.lead[hs % 2], attack: 0.01 });
    }
  }

  function tempo() {
    if (st.mode === 'menu') return 92;
    return Math.min(156, 122 + (st.intensity - 1) * 14) + (st.boss ? 6 : 0);
  }

  // Schedules every step that starts before `until` (audio time). Called often, a bit ahead of time.
  function schedule(until) {
    while (st.next < until) {
      if (st.step % 16 === 0) { st.bpm = tempo(); delay.delayTime.setTargetAtTime((60 / st.bpm) * 0.75, st.next, 0.05); delay2.delayTime.setTargetAtTime((60 / st.bpm) * 0.75, st.next, 0.05); }
      const len = 60 / st.bpm / 4;
      // swing: every other sixteenth a little late in the menu
      const t = st.next + (st.mode === 'menu' && st.step % 2 ? len * 0.12 : 0);
      if (st.mode !== 'off') playStep(st.step, t, len);
      st.next += len;
      st.step++;
    }
  }

  function set(mode, intensity = 1, { od = false, boss = false, muffle: m = 0 } = {}) {
    const now = ac.currentTime;
    if (mode !== st.mode) {
      // a new run starts a new song from its first bar; the menu also starts at its first bar
      if (mode === 'run' && st.mode !== 'run') { song = newSong(++songN); st.step = 0; st.next = Math.max(st.next, now + 0.05); }
      if (mode === 'menu' && st.mode !== 'menu') { st.step = 0; }
      level.gain.cancelScheduledValues(now);
      level.gain.setTargetAtTime(mode === 'dying' ? 0.0001 : 1, now, mode === 'dying' ? 0.5 : 0.05);
      st.mode = mode;
    }
    if (boss !== st.boss && boss && mode === 'run') { riser(now, 1.2); }
    st.intensity = intensity; st.od = od; st.boss = boss;
    const target = mode === 'dying' ? 180 : 18000 * Math.pow(0.03, m); // muffle 1 → about 540 Hz
    if (mode !== 'dying') level.gain.setTargetAtTime(1 - 0.45 * m, now, 0.08);
    if (Math.abs(target - st.muffleF) > 1) { muffle.frequency.setTargetAtTime(target, now, mode === 'dying' ? 0.4 : 0.08); st.muffleF = target; }
  }

  // 0..1, high right after a kick drum: the background pulses with the beat.
  function pulse(now) {
    if (st.mode === 'off' || st.mode === 'dying') return 0;
    let last = -1;
    for (const k of st.kicks) if (k <= now) last = k;
    return last < 0 ? 0 : Math.max(0, 1 - (now - last) * 5);
  }

  return { schedule, set, pulse, state: st };
}
