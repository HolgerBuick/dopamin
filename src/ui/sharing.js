// The share screen: a challenge link with its QR code, a picture card, and the ways to send it.
import { modeOf } from '../content/modes.js';
import { writeSave } from '../save.js';
import { challengeLink, drawCard } from '../share.js';
import { qrMatrix, drawQR } from '../qr.js';
import { zoneOf } from '../content/zones.js';
import { fmt } from '../util.js';
import { $, el, show } from './dom.js';

const BASE = location.origin + location.pathname;

// ui: save, tr, audio, vib, setScreen, banner, checkAchievements, run (getter)
export function createSharing(ui) {
  const { save, tr, audio, vib, setScreen, banner } = ui;

  // What is shared: after a run its score (and for the daily run the same world), else the record, else just the game.
  let shareData = null;
  function openShare(from) {
    audio.init(); audio.sfx.ui();
    const r = from === 'over' && ui.run?.result ? ui.run.result : null, best = save.best.score;
    // a journey stage has its own start and powers, which a link cannot carry: an invitation, not a challenge
    const stage = r && ui.run.stage;
    const link = stage ? BASE : r ? challengeLink(BASE, { score: r.score, mode: ui.run.mode, day: ui.run.day, week: ui.run.weekly?.week }) : challengeLink(BASE, { score: best });
    const text = stage ? tr('shareTextStage', { id: stage.id, n: fmt(r.score) }) : r ? tr(modeOf(ui.run).share, { n: fmt(r.score), b: r.bossKills }) : best ? tr('shareTextBest', { n: fmt(best) }) : tr('shareText');
    shareData = { from, r, link, text, card: null };
    setScreen('share');
    $('shareSub').textContent = r ? tr('shareSubRun', { n: fmt(r.score) }) : tr('shareSubGame');
    $('shareLink').textContent = link;
    const cv = $('qrCanvas'), q = qrMatrix(link), px = Math.ceil((q.size + 8) * 4);
    cv.width = cv.height = px;
    drawQR(cv.getContext('2d'), q, 0, 0, px);
    show('shareNative', !!navigator.share);
  }
  // The picture is drawn when first needed.
  function card() {
    if (!shareData.card) {
      const r = shareData.r;
      shareData.card = drawCard(document.createElement('canvas'), { r, best: save.best.score, link: shareData.link, tr, zoneName: r ? tr('zones.' + zoneOf(r.zone - 1).id) : '' });
    }
    return shareData.card;
  }
  const cardFile = () => new Promise((ok) => card().toBlob((b) => ok(new File([b], 'dopamin.png', { type: 'image/png' })), 'image/png'));
  function shared() {
    save.stats.shares++;
    writeSave(save);
    ui.checkAchievements();
  }
  $('shareNative').onclick = async () => {
    const { text, link } = shareData;
    try {
      const file = await cardFile();
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'DOPAMIN', text: `${text} ${link}` });
      else await navigator.share({ title: 'DOPAMIN', text, url: link });
      shared();
    } catch { /* closed without sharing */ }
  };
  $('shareCopy').onclick = async () => {
    const s = `${shareData.text} ${shareData.link}`;
    try { await navigator.clipboard.writeText(s); }
    catch {
      const ta = el('textarea'); ta.value = s; document.body.append(ta); ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
    }
    banner(tr('copied'), 'cyan'); audio.sfx.ui(); vib(15);
    shared();
  };
  $('shareImg').onclick = async () => {
    const a = el('a');
    a.href = URL.createObjectURL(await cardFile());
    a.download = 'dopamin.png';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    shared();
  };
  const enc = encodeURIComponent;
  const openLink = (url) => { window.open(url, '_blank', 'noopener'); shared(); };
  $('shareWa').onclick = () => openLink(`https://wa.me/?text=${enc(`${shareData.text} ${shareData.link}`)}`);
  $('shareTg').onclick = () => openLink(`https://t.me/share/url?url=${enc(shareData.link)}&text=${enc(shareData.text)}`);
  $('shareMail').onclick = () => { location.href = `mailto:?subject=${enc('DOPAMIN')}&body=${enc(`${shareData.text}\n\n${shareData.link}`)}`; shared(); };
  $('shareSms').onclick = () => { location.href = `sms:?&body=${enc(`${shareData.text} ${shareData.link}`)}`; shared(); };
  $('shareBack').onclick = () => { audio.sfx.ui(); setScreen(shareData.from === 'over' && ui.run?.result ? 'over' : shareData.from); };
  $('tShareBtn').onclick = () => openShare('settings');
  $('oShareBtn').onclick = () => openShare('over');

  return { open: openShare };
}
