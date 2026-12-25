// All sound is synthesized with WebAudio: effects and a beat that speeds up with the run's intensity.
// Nothing plays until init() is called from a user gesture (browser rule).
const PENT = [0, 3, 5, 7, 10];                // minor pentatonic: every combo step sounds good
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const ROOTS = [45, 41, 48, 43];               // bass: A F C G
const CHORDS = [[0, 3, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12]];

export function createAudio() {
  let ac = null, sfxBus, musicBus, noiseBuf;
  const on = { sound: true, music: true };
  const mus = { mode: 'off', intensity: 1, od: false, step: 0, next: 0, kicks: [] };

  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return; } // (iPhones also 'interrupt', e.g. for a call)
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 4;
    const master = ac.createGain(); master.gain.value = 0.9;
    master.connect(comp); comp.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.connect(master);
    musicBus = ac.createGain(); musicBus.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    mus.next = ac.currentTime + 0.05;
    setInterval(schedule, 25);
    apply();
  }

  function apply() {
    if (!ac) return;
    sfxBus.gain.value = on.sound ? 1 : 0;
    musicBus.gain.value = on.music ? 0.5 : 0;
  }
  function set(opts) { Object.assign(on, opts); apply(); }

  function tone(f, t, dur, { type = 'sine', vol = 0.2, to, bus = sfxBus, attack = 0.004, filter } = {}) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    if (filter) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = filter; g.connect(fl); fl.connect(bus); }
    else g.connect(bus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(t, dur, { vol = 0.2, type = 'bandpass', freq = 1000, to, q = 1, bus = sfxBus } = {}) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf;
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  // Sound effects: each gets the current audio time as first argument.
  const fx = {
    spark(t, combo, gold) {
      const i = Math.min(combo, 24), n = 69 + PENT[i % 5] + 12 * Math.floor(i / 5) - 12;
      tone(midi(n), t, 0.13, { type: 'triangle', vol: 0.12 });
      tone(midi(n + 12), t, 0.07, { vol: 0.04 });
      if (gold) [0, 4, 7, 12, 16].forEach((k, j) => tone(midi(81 + k), t + j * 0.045, 0.18, { type: 'triangle', vol: 0.09 }));
    },
    near(t) {
      noise(t, 0.28, { freq: 500, to: 6000, vol: 0.22, q: 2 });
      tone(1320, t + 0.03, 0.14, { vol: 0.07 });
    },
    dash(t) { noise(t, 0.16, { freq: 1200, to: 4000, vol: 0.16, q: 1.5 }); tone(500, t, 0.1, { type: 'triangle', to: 900, vol: 0.05 }); },
    bossIn(t) {
      [0, 0.35, 0.7].forEach((d) => { tone(110, t + d, 0.3, { type: 'sawtooth', vol: 0.14, filter: 900 }); tone(55, t + d, 0.35, { vol: 0.3 }); });
      noise(t, 1.1, { freq: 200, to: 3000, vol: 0.15, q: 2 });
    },
    bossHit(t) { tone(90, t, 0.3, { type: 'square', to: 40, vol: 0.25, filter: 1200 }); noise(t, 0.25, { freq: 1500, vol: 0.3 }); },
    bossDown(t) {
      tone(60, t, 1, { to: 25, vol: 0.5 });
      noise(t, 1.2, { type: 'lowpass', freq: 4000, to: 200, vol: 0.4 });
      [0, 4, 7, 12, 16, 19, 24, 28].forEach((k, j) => tone(midi(72 + k), t + 0.3 + j * 0.06, 0.4, { type: 'triangle', vol: 0.12 }));
    },
    smash(t) {
      tone(200, t, 0.2, { type: 'square', to: 45, vol: 0.18, filter: 1400 });
      noise(t, 0.14, { freq: 2600, vol: 0.22 });
    },
    hit(t) {
      tone(130, t, 0.45, { type: 'sawtooth', to: 30, vol: 0.3, filter: 800 });
      noise(t, 0.4, { type: 'lowpass', freq: 1400, vol: 0.4 });
    },
    shield(t) {
      tone(1000, t, 0.3, { type: 'triangle', to: 260, vol: 0.18 });
      noise(t, 0.25, { type: 'highpass', freq: 4000, vol: 0.14 });
    },
    shieldUp(t) { tone(600, t, 0.14, { type: 'triangle', to: 1300, vol: 0.08 }); },
    levelUp(t) {
      [0, 4, 7, 12, 16, 19, 24].forEach((k, j) => {
        tone(midi(72 + k), t + j * 0.05, 0.22, { type: 'square', vol: 0.05, filter: 3500 });
        tone(midi(72 + k), t + j * 0.05, 0.25, { type: 'triangle', vol: 0.07 });
      });
    },
    pick(t, rarity) {
      const big = rarity === 'epic' || rarity === 'legendary';
      const notes = rarity === 'legendary' ? [0, 4, 7, 11, 14, 19, 23, 26, 31] : big ? [0, 4, 7, 11, 14, 19, 24] : rarity === 'rare' ? [0, 4, 7, 12] : [0, 7];
      notes.forEach((k, j) => tone(midi(76 + k), t + j * 0.035, 0.3, { type: 'triangle', vol: 0.08 }));
      if (big) noise(t, 0.8, { type: 'highpass', freq: 6000, vol: 0.1 });
      if (rarity === 'legendary') tone(55, t, 0.8, { to: 110, vol: 0.4 });
    },
    od(t) {
      noise(t, 0.5, { freq: 300, to: 9000, vol: 0.22, q: 3 });
      tone(110, t, 0.5, { type: 'sawtooth', to: 880, vol: 0.12, filter: 2500 });
      tone(55, t + 0.45, 0.6, { to: 30, vol: 0.5 });
      noise(t + 0.45, 0.5, { type: 'lowpass', freq: 3000, vol: 0.3 });
    },
    odEnd(t) { tone(880, t, 0.35, { type: 'triangle', to: 220, vol: 0.1 }); },
    warn(t) { tone(1600, t, 0.05, { type: 'square', vol: 0.035 }); tone(1600, t + 0.09, 0.05, { type: 'square', vol: 0.035 }); },
    laser(t) {
      noise(t, 0.3, { freq: 3500, to: 400, vol: 0.16, q: 4 });
      tone(240, t, 0.3, { type: 'sawtooth', to: 120, vol: 0.08, filter: 1800 });
    },
    boom(t) { tone(90, t, 0.35, { to: 40, vol: 0.3 }); noise(t, 0.3, { type: 'lowpass', freq: 900, vol: 0.25 }); },
    nova(t) { tone(60, t, 0.6, { to: 25, vol: 0.5 }); noise(t, 0.6, { freq: 8000, to: 200, vol: 0.3 }); },
    alarm(t) { [0, 0.16].forEach((d) => tone(700, t + d, 0.12, { type: 'sawtooth', to: 1100, vol: 0.06, filter: 3000 })); },
    milestone(t) { [0, 4, 7, 11].forEach((k) => tone(midi(81 + k), t, 0.4, { type: 'square', vol: 0.035, filter: 4500 })); },
    comboLost(t) { tone(440, t, 0.3, { type: 'triangle', to: 160, vol: 0.09 }); },
    death(t) {
      tone(220, t, 1.3, { type: 'sawtooth', to: 35, vol: 0.25, filter: 900 });
      noise(t, 1.1, { type: 'lowpass', freq: 2500, to: 100, vol: 0.4 });
    },
    tick(t, i) { tone(700 + Math.min(i, 40) * 30, t, 0.04, { type: 'square', vol: 0.035, filter: 5000 }); },
    coin(t, i) { tone(1300 + Math.min(i, 30) * 25, t, 0.08, { type: 'triangle', vol: 0.07 }); },
    record(t) {
      [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((k, j) => {
        tone(midi(72 + k), t + j * 0.08, 0.3, { type: 'triangle', vol: 0.12 });
        tone(midi(60 + k), t + j * 0.08, 0.2, { type: 'square', vol: 0.03, filter: 2500 });
      });
    },
    // a power-up taken: a quick rising sweep and a chord
    power(t) {
      noise(t, 0.25, { freq: 800, to: 7000, vol: 0.15, q: 2 });
      [0, 7, 12, 16].forEach((k, j) => tone(midi(79 + k), t + j * 0.04, 0.25, { type: 'triangle', vol: 0.09 }));
    },
    powerSpawn(t) { tone(midi(91), t, 0.12, { type: 'triangle', vol: 0.05 }); tone(midi(96), t + 0.07, 0.15, { type: 'triangle', vol: 0.05 }); },
    // a new zone: a big whoosh and a bright chord
    zone(t) {
      noise(t, 0.9, { freq: 200, to: 8000, vol: 0.25, q: 1.5 });
      tone(55, t + 0.5, 0.8, { to: 30, vol: 0.4 });
      [0, 4, 7, 11, 14].forEach((k) => tone(midi(72 + k), t + 0.5, 0.9, { type: 'square', vol: 0.03, filter: 4000 }));
    },
    ui(t) { tone(750, t, 0.06, { type: 'triangle', vol: 0.07 }); },
    // a bounty caught: a quick cascade of coins and a shimmer
    bounty(t) {
      [0, 4, 7, 12, 16, 19].forEach((k, j) => tone(midi(84 + k), t + j * 0.045, 0.18, { type: 'triangle', vol: 0.08 }));
      noise(t + 0.05, 0.4, { type: 'highpass', freq: 6000, vol: 0.08 });
    },
    // the Tempest rams: a low rising rumble
    charge(t) { tone(55, t, 0.45, { type: 'sawtooth', to: 140, vol: 0.18, filter: 700 }); noise(t, 0.4, { type: 'lowpass', freq: 400, to: 1500, vol: 0.25 }); },
    // the last seconds of a run with a time limit; the final one higher
    countdown(t, last) { tone(last ? 1320 : 880, t, last ? 0.25 : 0.09, { type: 'square', vol: 0.05, filter: 5000 }); },
    // time up: a soft gong
    timeUp(t) { [110, 165, 220, 330].forEach((f, j) => tone(f, t, 1.4 - j * 0.2, { type: j ? 'sine' : 'triangle', vol: 0.12 / (j + 1) })); },
    // the Eclipse appears somewhere else: a quick shimmer up and down
    blink(t) { tone(700, t, 0.16, { type: 'sine', to: 2100, vol: 0.1 }); tone(2100, t + 0.1, 0.22, { type: 'triangle', to: 500, vol: 0.06 }); },
    // a splitter bursts: a short glassy crack
    split(t) { noise(t, 0.12, { type: 'highpass', freq: 3000, vol: 0.12 }); tone(1500, t, 0.1, { type: 'square', to: 600, vol: 0.03, filter: 4000 }); },
    // a legendary chain: dash ready again
    refund(t) { tone(1200, t, 0.08, { type: 'triangle', to: 2400, vol: 0.06 }); },
  };
  const sfx = {};
  for (const [k, f] of Object.entries(fx)) sfx[k] = (...a) => { if (ac && on.sound) f(ac.currentTime, ...a); };

  // --- music: a small step sequencer, scheduled a little ahead of time ---
  const bpm = () => (mus.mode === 'menu' ? 96 : Math.min(170, 118 + (mus.intensity - 1) * 22) + (mus.od ? 8 : 0));
  const stepLen = () => 60 / bpm() / 4;
  function schedule() {
    // after a stall (a busy or sleeping phone) go on from now, instead of playing the missed beats all at once
    if (mus.next < ac.currentTime - 0.2) mus.next = ac.currentTime;
    while (mus.next < ac.currentTime + 0.12) { playStep(mus.step, mus.next); mus.next += stepLen(); mus.step++; }
  }
  function kick(t) {
    tone(150, t, 0.22, { to: 40, vol: 0.55, bus: musicBus });
    mus.kicks.push(t);
    if (mus.kicks.length > 8) mus.kicks.shift();
  }
  function playStep(s, t) {
    if (mus.mode === 'off' || !on.music) return;
    const i = s % 16, bar = Math.floor(s / 16) % 4, root = ROOTS[bar], run = mus.mode === 'run', b = musicBus;
    if (i % 4 === 0 && (run || i % 8 === 0)) kick(t);
    if (run && (i === 4 || i === 12)) { noise(t, 0.14, { freq: 1800, vol: 0.16, q: 0.8, bus: b }); tone(190, t, 0.08, { vol: 0.07, to: 140, bus: b }); }
    if (run && (i % 2 === 1 || mus.intensity > 1.8)) noise(t, 0.03, { type: 'highpass', freq: 7000, vol: i % 2 ? 0.05 : 0.025, bus: b });
    if (i % 2 === 0) {
      const n = root + ((i / 2) % 2 ? 12 : 0);
      const cut = run ? 450 + mus.intensity * 250 + (mus.od ? 1800 : 0) : 380;
      tone(midi(n), t, stepLen() * 1.8, { type: 'sawtooth', vol: run ? 0.07 : 0.045, filter: cut, bus: b });
    }
    if (mus.od || (i % 4 === 2 && !run) || (run && mus.intensity > 2.2 && i % 2 === 0)) {
      const ch = CHORDS[bar], n = root + 24 + ch[(s >> (mus.od ? 0 : 1)) % 4];
      tone(midi(n), t, 0.1, { type: 'square', vol: mus.od ? 0.035 : 0.022, filter: 3200, bus: b });
    }
  }
  function music(mode, intensity = 1, od = false) { mus.mode = mode; mus.intensity = intensity; mus.od = od; }

  // 0..1, high right after a kick drum: the background pulses with the beat.
  function pulse() {
    if (!ac || !on.music || mus.mode === 'off') return 0;
    const now = ac.currentTime;
    let last = -1;
    for (const k of mus.kicks) if (k <= now) last = k;
    return last < 0 ? 0 : Math.max(0, 1 - (now - last) * 5);
  }

  // the app went to the background (or came back): no sound from a hidden app
  function idle(hidden) { if (ac) { if (hidden) ac.suspend(); else ac.resume(); } }

  return { init, set, sfx, music, pulse, idle };
}
