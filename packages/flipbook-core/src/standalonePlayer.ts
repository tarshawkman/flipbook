/**
 * Generates self-contained vanilla CSS & JS for exported standalone HTML5 flipbooks.
 * Zero external dependencies, zero CDN scripts, works over file:// and HTTP.
 */

export const STANDALONE_VIEWER_CSS = `
:root {
  --font-sans: "Inter", "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  --bg-desk: #09090b;
  --surface: #111113;
  --surface-strong: #16161a;
  --border: #27272a;
  --border-strong: #3f3f46;
  --text: #fafafa;
  --text-muted: #a1a1aa;
  --accent: #fafafa;
  --accent-soft: #1d1d22;
  --shadow-book: 0 20px 44px rgba(0, 0, 0, 0.52);
}
[data-theme="light"] {
  --bg-desk: #f4f4f5;
  --surface: #ffffff;
  --surface-strong: #fafafa;
  --border: #e4e4e7;
  --border-strong: #d4d4d8;
  --text: #09090b;
  --text-muted: #52525b;
  --accent: #09090b;
  --accent-soft: #ededf0;
  --shadow-book: 0 16px 36px rgba(9, 9, 11, 0.16);
}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: 100%; height: 100%; overflow: hidden;
  font-family: var(--font-sans);
  background: var(--bg-desk);
  color: var(--text);
  user-select: none;
  -webkit-font-smoothing: antialiased;
}
.app {
  position: relative; width: 100%; height: 100%;
  display: flex; flex-direction: column;
}
.topbar {
  position: fixed; top: 0; left: 0; right: 0; height: 48px; padding: 0 16px; z-index: 20;
  display: flex; align-items: center; justify-content: space-between;
  background: var(--surface); border-bottom: 1px solid var(--border);
}
.title-pill {
  font-size: 13px; font-weight: 500; letter-spacing: -0.01em;
  max-width: min(70vw, 480px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.stage {
  flex: 1; width: 100%; height: 100%;
  display: flex; align-items: center; justify-content: center;
  overflow: hidden; cursor: default;
  padding: 64px 24px 76px;
}
.stage.pannable { cursor: grab; }
.stage.panning { cursor: grabbing; }
.book-viewport {
  position: relative;
  transform-origin: center center;
  transition: transform 0.15s ease-out;
  will-change: transform;
}
.stage.panning .book-viewport { transition: none; }
.book {
  position: relative;
  display: flex;
  align-items: stretch;
  justify-content: center;
  perspective: 2200px;
  border-radius: 2px;
  box-shadow: var(--shadow-book);
  background: #fff;
}
.book.cover-only {
  background: transparent;
  box-shadow: none;
}
.page-slot {
  position: relative;
  background: #fff;
  overflow: hidden;
  flex-shrink: 0;
}
.book.cover-only .page-slot.single-cover {
  box-shadow: var(--shadow-book);
  border-radius: 2px;
}
.page-slot img {
  display: block; width: 100%; height: 100%;
  object-fit: contain; pointer-events: none;
  background: #fff;
}
.page-slot.left::after {
  content: ""; position: absolute; inset: 0 0 0 auto; width: 30px; pointer-events: none;
  background: linear-gradient(to left, rgba(0,0,0,0.18), rgba(0,0,0,0.05) 40%, transparent);
}
.page-slot.right::after {
  content: ""; position: absolute; inset: 0 auto 0 0; width: 30px; pointer-events: none;
  background: linear-gradient(to right, rgba(0,0,0,0.16), rgba(0,0,0,0.04) 40%, transparent);
}
.flip-leaf {
  position: absolute; top: 0; bottom: 0;
  transform-style: preserve-3d;
  pointer-events: none; z-index: 5;
  box-shadow: 0 12px 28px rgba(0,0,0,0.32);
}
.flip-face {
  position: absolute; inset: 0; backface-visibility: hidden;
  background: #fff; overflow: hidden;
}
.flip-face img { width: 100%; height: 100%; object-fit: contain; display: block; }
.flip-face.back { transform: rotateY(180deg); }
.nav-zone {
  position: absolute; top: 0; bottom: 0; width: 18%; z-index: 6;
  cursor: pointer;
}
.nav-zone.prev { left: 0; }
.nav-zone.next { right: 0; }
.side-arrow {
  position: fixed; top: 50%; transform: translateY(-50%); z-index: 15;
  width: 34px; height: 44px; border-radius: 6px;
  border: 1px solid var(--border); background: var(--surface);
  color: var(--text-muted);
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; transition: background 0.12s, border-color 0.12s, color 0.12s, opacity 0.12s;
}
.side-arrow:hover:not(:disabled) { background: var(--surface-strong); border-color: var(--border-strong); color: var(--text); }
.side-arrow:disabled { opacity: 0.25; cursor: not-allowed; }
.side-arrow.prev { left: 16px; }
.side-arrow.next { right: 16px; }
.toolbar-wrap {
  position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
  z-index: 25; max-width: calc(100vw - 24px);
}
.toolbar {
  display: flex; align-items: center; gap: 2px;
  padding: 4px 6px; border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  overflow-x: auto; scrollbar-width: none;
}
.toolbar::-webkit-scrollbar { display: none; }
.tb-btn {
  width: 30px; height: 30px; border-radius: 6px;
  border: 1px solid transparent; background: transparent; color: var(--text-muted);
  display: inline-flex; align-items: center; justify-content: center;
  cursor: pointer; flex-shrink: 0; font-family: var(--font-mono); font-size: 11px;
  transition: background 0.12s, color 0.12s, border-color 0.12s;
}
.tb-btn:hover:not(:disabled) { background: var(--surface-strong); color: var(--text); }
.tb-btn.active { background: var(--accent-soft); color: var(--text); border-color: var(--border-strong); }
.tb-btn:disabled { opacity: 0.3; cursor: not-allowed; }
.tb-sep { width: 1px; height: 18px; background: var(--border); margin: 0 4px; flex-shrink: 0; }
.page-jump {
  display: inline-flex; align-items: center; gap: 6px;
  font-family: var(--font-mono); font-size: 12px; color: var(--text-muted); padding: 0 4px; flex-shrink: 0;
}
.page-jump input {
  width: 44px; height: 24px; border-radius: 5px;
  border: 1px solid var(--border); background: var(--bg-desk);
  color: var(--text); text-align: center; font-family: var(--font-mono); font-size: 12px;
  outline: none;
}
.page-jump input:focus { border-color: var(--border-strong); }
.drawer {
  position: fixed; top: 0; bottom: 0; left: 0; width: min(300px, 85vw);
  background: var(--surface);
  border-right: 1px solid var(--border); z-index: 40;
  transform: translateX(-100%); transition: transform 0.2s ease;
  display: flex; flex-direction: column;
}
.drawer.open { transform: translateX(0); }
.drawer-header {
  display: flex; align-items: center; justify-content: space-between;
  height: 48px; padding: 0 12px 0 16px; border-bottom: 1px solid var(--border); font-weight: 500; font-size: 13px;
}
.thumbs-grid {
  flex: 1; overflow-y: auto; padding: 12px;
  display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; align-content: start;
}
.thumb-item {
  border: 1px solid var(--border); border-radius: 6px; padding: 5px;
  background: var(--bg-desk); cursor: pointer; text-align: center;
  color: var(--text-muted); font-family: var(--font-mono); font-size: 11px;
  transition: border-color 0.12s, color 0.12s;
}
.thumb-item img { width: 100%; border-radius: 3px; display: block; margin-bottom: 5px; background: #fff; }
.thumb-item.active { border-color: var(--text); color: var(--text); background: var(--surface-strong); }
.backdrop {
  position: fixed; inset: 0; background: rgba(0,0,0,0.52); z-index: 35;
  opacity: 0; pointer-events: none; transition: opacity 0.18s;
}
.backdrop.open { opacity: 1; pointer-events: auto; }
@media (max-width: 720px) {
  .side-arrow { display: none; }
  .stage { padding: 58px 10px 72px; }
}
`;

export const STANDALONE_VIEWER_JS = `
(function() {
  var cfg = window.__FLIPBOOK_DATA__;
  if (!cfg || !cfg.pages || !cfg.pages.length) return;

  var total = cfg.pages.length;
  var aspect = cfg.aspectRatio || 0.707;
  var current = 1; // 1-based page number
  var spreadPref = 'auto'; // auto | double | single
  var zoom = 1;
  var panX = 0, panY = 0;
  var isPanning = false, startX = 0, startY = 0;
  var soundEnabled = false;
  var isFlipping = false;
  var audioCtx = null, noiseBuf = null;
  var theme = 'dark';

  var stage = document.getElementById('stage');
  var viewport = document.getElementById('viewport');
  var book = document.getElementById('book');
  var pageInput = document.getElementById('pageInput');
  var pageTotal = document.getElementById('pageTotal');
  var titleEl = document.getElementById('bookTitle');
  var drawer = document.getElementById('drawer');
  var backdrop = document.getElementById('backdrop');
  var thumbsGrid = document.getElementById('thumbsGrid');

  titleEl.textContent = cfg.title || 'Flipbook';
  document.title = (cfg.title || 'Flipbook') + ' — HTML5 Flipbook';
  pageTotal.textContent = '/ ' + total;

  function isDoubleMode() {
    if (spreadPref === 'single') return false;
    if (spreadPref === 'double') return true;
    return window.innerWidth >= 820 && total > 1;
  }

  function computePageSize() {
    var double = isDoubleMode();
    var padX = window.innerWidth >= 820 ? 120 : 28;
    var padY = 152;
    var availW = Math.max(240, window.innerWidth - padX);
    var availH = Math.max(280, window.innerHeight - padY);
    var maxSingleW = double ? availW / 2 : availW;
    var h = availH;
    var w = h * aspect;
    if (w > maxSingleW) {
      w = maxSingleW;
      h = w / aspect;
    }
    return { w: Math.floor(w), h: Math.floor(h), double: double };
  }

  function getSpread(pageNum, double) {
    if (!double) return [pageNum];
    if (pageNum <= 1) return [null, 1];
    var left = pageNum % 2 === 0 ? pageNum : pageNum - 1;
    var right = left + 1 <= total ? left + 1 : null;
    return [left, right];
  }

  function playTurnSound() {
    if (!soundEnabled) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      if (!noiseBuf) {
        var len = Math.floor(audioCtx.sampleRate * 0.25);
        noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        var ch = noiseBuf.getChannelData(0), last = 0;
        for (var i = 0; i < len; i++) {
          ch[i] = (last + 0.35 * (Math.random() * 2 - 1)) / 1.35;
          last = ch[i];
        }
      }
      var src = audioCtx.createBufferSource();
      src.buffer = noiseBuf;
      var flt = audioCtx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(1200, audioCtx.currentTime);
      flt.frequency.exponentialRampToValueAtTime(2200, audioCtx.currentTime + 0.08);
      var gn = audioCtx.createGain();
      gn.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gn.gain.exponentialRampToValueAtTime(0.08, audioCtx.currentTime + 0.05);
      gn.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.24);
      src.connect(flt); flt.connect(gn); gn.connect(audioCtx.destination);
      src.start(); src.stop(audioCtx.currentTime + 0.25);
    } catch (e) {}
  }

  function updateTransform() {
    viewport.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
    stage.classList.toggle('pannable', zoom > 1.01);
  }

  function makeSlot(pageNum, cls, w, h) {
    var div = document.createElement('div');
    div.className = 'page-slot ' + cls;
    div.style.width = w + 'px';
    div.style.height = h + 'px';
    if (pageNum && pageNum >= 1 && pageNum <= total) {
      var img = document.createElement('img');
      img.src = cfg.pages[pageNum - 1];
      img.alt = 'Page ' + pageNum;
      img.draggable = false;
      div.appendChild(img);
    }
    return div;
  }

  function render() {
    var size = computePageSize();
    var spread = getSpread(current, size.double);
    book.innerHTML = '';

    var isCoverOnly = size.double && spread[0] === null && spread[1] === 1;
    var isBackOnly = size.double && spread[0] !== null && spread[1] === null;
    book.classList.toggle('cover-only', isCoverOnly || isBackOnly);

    if (!size.double) {
      book.appendChild(makeSlot(spread[0], 'single-cover', size.w, size.h));
    } else if (isCoverOnly) {
      book.appendChild(makeSlot(1, 'single-cover', size.w, size.h));
    } else if (isBackOnly) {
      book.appendChild(makeSlot(spread[0], 'single-cover', size.w, size.h));
    } else {
      book.appendChild(makeSlot(spread[0], 'left', size.w, size.h));
      book.appendChild(makeSlot(spread[1], 'right', size.w, size.h));
    }

    var prevZone = document.createElement('div');
    prevZone.className = 'nav-zone prev';
    prevZone.onclick = function() { if (zoom <= 1.02) goPrev(); };
    var nextZone = document.createElement('div');
    nextZone.className = 'nav-zone next';
    nextZone.onclick = function() { if (zoom <= 1.02) goNext(); };
    book.appendChild(prevZone);
    book.appendChild(nextZone);

    pageInput.value = String(current);
    var atStart = current <= 1;
    var atEnd = size.double ? (spread[1] === total || (spread[0] === total && spread[1] === null)) : current >= total;

    document.getElementById('btnFirst').disabled = atStart;
    document.getElementById('btnPrev').disabled = atStart;
    document.getElementById('arrowPrev').disabled = atStart;
    document.getElementById('btnNext').disabled = atEnd;
    document.getElementById('btnLast').disabled = atEnd;
    document.getElementById('arrowNext').disabled = atEnd;
    document.getElementById('btnSpread').classList.toggle('active', size.double);

    var thumbEls = thumbsGrid.querySelectorAll('.thumb-item');
    for (var i = 0; i < thumbEls.length; i++) {
      var p = i + 1;
      thumbEls[i].classList.toggle('active', spread.indexOf(p) !== -1);
    }
    updateTransform();
  }

  function animateFlip(nextPage, dir) {
    if (isFlipping || nextPage === current) {
      current = nextPage;
      render();
      return;
    }
    var size = computePageSize();
    if (!size.double || isCoverTransition(current, nextPage)) {
      current = nextPage;
      playTurnSound();
      render();
      return;
    }
    isFlipping = true;
    playTurnSound();
    var oldSpread = getSpread(current, true);
    var newSpread = getSpread(nextPage, true);
    var leaf = document.createElement('div');
    leaf.className = 'flip-leaf';
    leaf.style.width = size.w + 'px';
    leaf.style.height = size.h + 'px';

    var front = document.createElement('div');
    front.className = 'flip-face front';
    var back = document.createElement('div');
    back.className = 'flip-face back';

    var frontPage = dir > 0 ? oldSpread[1] : oldSpread[0];
    var backPage = dir > 0 ? newSpread[0] : newSpread[1];
    if (frontPage) { var fi = document.createElement('img'); fi.src = cfg.pages[frontPage - 1]; front.appendChild(fi); }
    if (backPage) { var bi = document.createElement('img'); bi.src = cfg.pages[backPage - 1]; back.appendChild(bi); }

    leaf.appendChild(front);
    leaf.appendChild(back);
    if (dir > 0) {
      leaf.style.left = size.w + 'px';
      leaf.style.transformOrigin = 'left center';
      leaf.style.transform = 'rotateY(0deg)';
    } else {
      leaf.style.left = '0px';
      leaf.style.transformOrigin = 'right center';
      leaf.style.transform = 'rotateY(0deg)';
    }
    leaf.style.transition = 'transform 0.42s cubic-bezier(0.25, 0.72, 0.25, 1)';
    book.appendChild(leaf);

    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        leaf.style.transform = dir > 0 ? 'rotateY(-180deg)' : 'rotateY(180deg)';
      });
    });

    setTimeout(function() {
      current = nextPage;
      isFlipping = false;
      render();
    }, 430);
  }

  function isCoverTransition(fromP, toP) {
    return fromP === 1 || toP === 1 || fromP === total || toP === total;
  }

  function goTo(p) {
    var target = Math.max(1, Math.min(total, p));
    if (target === current) return;
    animateFlip(target, target > current ? 1 : -1);
  }

  function goPrev() {
    var double = isDoubleMode();
    if (!double) { goTo(current - 1); return; }
    if (current <= 1) return;
    if (current <= 3) { goTo(1); return; }
    var left = current % 2 === 0 ? current : current - 1;
    goTo(Math.max(1, left - 2));
  }

  function goNext() {
    var double = isDoubleMode();
    if (!double) { goTo(current + 1); return; }
    if (current <= 1) { goTo(2); return; }
    var left = current % 2 === 0 ? current : current - 1;
    if (left + 2 <= total) goTo(left + 2);
  }

  function setZoom(val) {
    zoom = Math.max(1, Math.min(3, Math.round(val * 100) / 100));
    if (zoom <= 1) { panX = 0; panY = 0; }
    updateTransform();
  }

  function buildThumbs() {
    thumbsGrid.innerHTML = '';
    for (var i = 0; i < total; i++) {
      (function(pageNum) {
        var btn = document.createElement('button');
        btn.className = 'thumb-item';
        var img = document.createElement('img');
        img.src = cfg.pages[pageNum - 1];
        img.loading = 'lazy';
        img.alt = 'Page ' + pageNum;
        var lbl = document.createElement('span');
        lbl.textContent = String(pageNum);
        btn.appendChild(img);
        btn.appendChild(lbl);
        btn.onclick = function() {
          goTo(pageNum);
          toggleDrawer(false);
        };
        thumbsGrid.appendChild(btn);
      })(i + 1);
    }
  }

  function toggleDrawer(open) {
    drawer.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
  }

  document.getElementById('btnFirst').onclick = function() { goTo(1); };
  document.getElementById('btnPrev').onclick = goPrev;
  document.getElementById('arrowPrev').onclick = goPrev;
  document.getElementById('btnNext').onclick = goNext;
  document.getElementById('arrowNext').onclick = goNext;
  document.getElementById('btnLast').onclick = function() { goTo(total); };
  document.getElementById('btnZoomIn').onclick = function() { setZoom(zoom + 0.25); };
  document.getElementById('btnZoomOut').onclick = function() { setZoom(zoom - 0.25); };
  document.getElementById('btnZoomReset').onclick = function() { setZoom(1); };
  document.getElementById('btnSpread').onclick = function() {
    spreadPref = isDoubleMode() ? 'single' : 'double';
    render();
  };
  document.getElementById('btnThumbs').onclick = function() { toggleDrawer(!drawer.classList.contains('open')); };
  document.getElementById('btnCloseDrawer').onclick = function() { toggleDrawer(false); };
  backdrop.onclick = function() { toggleDrawer(false); };
  document.getElementById('btnSound').onclick = function() {
    soundEnabled = !soundEnabled;
    this.classList.toggle('active', soundEnabled);
  };
  document.getElementById('btnTheme').onclick = function() {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
  };
  document.getElementById('btnFull').onclick = function() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen && document.exitFullscreen();
    }
  };

  pageInput.onchange = function() {
    var val = parseInt(pageInput.value, 10);
    if (!isNaN(val)) goTo(val);
    else pageInput.value = String(current);
  };

  stage.addEventListener('pointerdown', function(e) {
    if (zoom <= 1.01) return;
    isPanning = true;
    startX = e.clientX - panX;
    startY = e.clientY - panY;
    stage.classList.add('panning');
    stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', function(e) {
    if (!isPanning) return;
    panX = e.clientX - startX;
    panY = e.clientY - startY;
    updateTransform();
  });
  function stopPan() { isPanning = false; stage.classList.remove('panning'); }
  stage.addEventListener('pointerup', stopPan);
  stage.addEventListener('pointercancel', stopPan);

  window.addEventListener('keydown', function(e) {
    if (document.activeElement === pageInput) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); goNext(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goPrev(); }
    else if (e.key === 'Home') { e.preventDefault(); goTo(1); }
    else if (e.key === 'End') { e.preventDefault(); goTo(total); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(zoom + 0.25); }
    else if (e.key === '-') { e.preventDefault(); setZoom(zoom - 0.25); }
    else if (e.key === '0') { e.preventDefault(); setZoom(1); }
    else if (e.key === 'f' || e.key === 'F') { document.getElementById('btnFull').click(); }
    else if (e.key === 'Escape') { toggleDrawer(false); }
  });

  window.addEventListener('resize', render);

  var touchStartX = null;
  stage.addEventListener('touchstart', function(e) {
    if (zoom > 1.05 || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
  }, { passive: true });
  stage.addEventListener('touchend', function(e) {
    if (touchStartX === null || e.changedTouches.length !== 1) return;
    var dx = e.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    if (Math.abs(dx) > 50) {
      if (dx < 0) goNext();
      else goPrev();
    }
  }, { passive: true });

  if (!cfg.includeSound) {
    var sb = document.getElementById('btnSound');
    if (sb) sb.style.display = 'none';
  }

  buildThumbs();
  render();
})();
`;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

export interface StandaloneHtmlParams {
  title: string;
  aspectRatio: number;
  pages: string[];
  includeSound: boolean;
  inlineAssets: boolean;
}

export function buildStandaloneHtml(params: StandaloneHtmlParams): string {
  const safeTitle = escapeHtml(params.title);
  const dataJson = safeJsonForScript({
    title: params.title,
    aspectRatio: params.aspectRatio,
    pages: params.pages,
    includeSound: params.includeSound,
  });

  const cssBlock = params.inlineAssets
    ? `<style>${STANDALONE_VIEWER_CSS}</style>`
    : `<link rel="stylesheet" href="viewer.css">`;

  const jsBlock = params.inlineAssets
    ? `<script>${STANDALONE_VIEWER_JS}</script>`
    : `<script src="viewer.js"></script>`;

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${safeTitle} — HTML5 Flipbook</title>
${cssBlock}
</head>
<body>
<div class="app">
  <div class="topbar">
    <div class="title-pill" id="bookTitle">${safeTitle}</div>
  </div>
  <button class="side-arrow prev" id="arrowPrev" title="Previous page" aria-label="Previous page">&#x2039;</button>
  <button class="side-arrow next" id="arrowNext" title="Next page" aria-label="Next page">&#x203A;</button>
  <div class="stage" id="stage">
    <div class="book-viewport" id="viewport">
      <div class="book" id="book"></div>
    </div>
  </div>
  <div class="toolbar-wrap">
    <div class="toolbar">
      <button class="tb-btn" id="btnFirst" title="First page" aria-label="First page">&#x00AB;</button>
      <button class="tb-btn" id="btnPrev" title="Previous page" aria-label="Previous page">&#x2039;</button>
      <div class="page-jump">
        <input id="pageInput" type="number" min="1" value="1" aria-label="Current page">
        <span id="pageTotal">/ 1</span>
      </div>
      <button class="tb-btn" id="btnNext" title="Next page" aria-label="Next page">&#x203A;</button>
      <button class="tb-btn" id="btnLast" title="Last page" aria-label="Last page">&#x00BB;</button>
      <div class="tb-sep"></div>
      <button class="tb-btn" id="btnZoomOut" title="Zoom out" aria-label="Zoom out">&#x2212;</button>
      <button class="tb-btn" id="btnZoomReset" title="Reset zoom" aria-label="Reset zoom">1:1</button>
      <button class="tb-btn" id="btnZoomIn" title="Zoom in" aria-label="Zoom in">+</button>
      <div class="tb-sep"></div>
      <button class="tb-btn" id="btnSpread" title="Toggle single/double page" aria-label="Toggle spread">&#x25EB;</button>
      <button class="tb-btn" id="btnThumbs" title="Thumbnails" aria-label="Thumbnails">&#x25A6;</button>
      <button class="tb-btn" id="btnSound" title="Toggle page-turn sound" aria-label="Toggle sound">&#x1F50A;</button>
      <button class="tb-btn" id="btnTheme" title="Toggle dark/light theme" aria-label="Toggle theme">&#x25D0;</button>
      <button class="tb-btn" id="btnFull" title="Fullscreen" aria-label="Fullscreen">&#x26F6;</button>
    </div>
  </div>
  <div class="backdrop" id="backdrop"></div>
  <aside class="drawer" id="drawer" aria-label="Page thumbnails">
    <div class="drawer-header">
      <span>Pages</span>
      <button class="tb-btn" id="btnCloseDrawer" aria-label="Close thumbnails">&#x2715;</button>
    </div>
    <div class="thumbs-grid" id="thumbsGrid"></div>
  </aside>
</div>
<script>window.__FLIPBOOK_DATA__ = ${dataJson};</script>
${jsBlock}
</body>
</html>`;
}
