// Writes app data onto the official blank NRF PDFs, so the output looks exactly like the paper form.
// Box positions were measured from: NRF 014 V7.1, 015A V7.0, 015B V7.1, 015C V4.0, 015D V2.0, 017 V4.0 (A4).
// Coordinates below are [x0, y0, x1, y1] in PDF points measured from the TOP-LEFT of the page.
(function (G) {
  const H = 841.89;
  const EXPECT_PAGES = { '017': 2, '014': 2, '015A': 1, '015B': 1, '015C': 2, '015D': 2 };

  function b64(s) {
    const bin = atob(s); const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }

  // bytes = an UNLOCKED blank form to write onto, or null to make a print-on-form overlay
  // (blank A4 pages carrying only the answers, positioned to land in the boxes of the printed paper form).
  async function fill(formId, v, bytes, L) {
    const { PDFDocument, StandardFonts, rgb } = L;
    if (!EXPECT_PAGES[formId]) throw new Error('No official PDF layout for ' + formId);
    let doc, overlay = !bytes;
    if (bytes) {
      try { doc = await PDFDocument.load(bytes); }
      catch (e) { if (/encrypt/i.test(e.message)) { const er = new Error('This PDF is locked against editing, so the app will not write onto it.'); er.locked = true; throw er; } throw e; }
    } else {
      doc = await PDFDocument.create();
      for (let i = 0; i < EXPECT_PAGES[formId]; i++) doc.addPage([595.28, 841.89]);
    }
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const ink = rgb(0.05, 0.12, 0.45);   // dark blue "pen" so filled entries stand out from the printed form
    const warnings = [];
    const n = doc.getPageCount();
    if (!overlay && n !== EXPECT_PAGES[formId])
      warnings.push(`This blank has ${n} page(s); the app expects ${EXPECT_PAGES[formId]}. It may be a different version of the form, so check the boxes line up.`);

    // ---------- drawing helpers ----------
    const clean = (s, multi) => {
      s = String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/→/g, '->');
      s = s.replace(/[^\n\x20-\x7E\xA0-\xFF–—…•]/g, '');
      return multi ? s.trim() : s.replace(/\s*\n\s*/g, ' ').trim();
    };
    const W = (s, size) => font.widthOfTextAtSize(s, size);
    function wrap(s, size, w) {
      const out = [];
      for (const para of s.split('\n')) {
        let line = '';
        for (let word of para.split(/\s+/).filter(Boolean)) {
          while (W(word, size) > w) {             // break very long words
            let k = word.length; while (k > 1 && W(word.slice(0, k), size) > w) k--;
            if (line) { out.push(line); line = ''; }
            out.push(word.slice(0, k)); word = word.slice(k);
          }
          const t = line ? line + ' ' + word : word;
          if (W(t, size) > w && line) { out.push(line); line = word; } else line = t;
        }
        out.push(line);
      }
      while (out.length && !out[out.length - 1]) out.pop();
      return out;
    }
    // single-line text in a box (shrinks to fit, wraps if the box is tall enough)
    function T(page, s, box, o = {}) {
      s = clean(s); if (!s) return;
      const [x0, y0, x1, y1] = box; const pad = o.pad ?? 2.5; const w = x1 - x0 - pad * 2;
      let size = o.size || 9;
      while (size > 6 && W(s, size) > w) size -= 0.5;
      if (W(s, size) > w) {
        const lh = size * 1.08; const maxL = Math.floor((y1 - y0 - 1) / lh);
        if (maxL > 1) return TA(page, s, box, { size, pad: 1.5 });
        while (s.length > 1 && W(s + '…', size) > w) s = s.slice(0, -1);
        s += '…';
      }
      const tw = W(s, size);
      let x = x0 + pad;
      if (o.align === 'right') x = x1 - pad - tw;
      if (o.align === 'center') x = (x0 + x1 - tw) / 2;
      page.drawText(s, { x, y: H - y1 + ((y1 - y0) - size * 0.7) / 2, size, font, color: ink });
    }
    // multi-line text, top-left aligned, shrinks to fit
    function TA(page, s, box, o = {}) {
      s = clean(s, true); if (!s) return;
      const [x0, y0, x1, y1] = box; const pad = o.pad ?? 3; const w = x1 - x0 - pad * 2;
      let size = o.size || 9, lines, lh;
      for (;;) { lines = wrap(s, size, w); lh = size * 1.12; if (lines.length * lh <= y1 - y0 - pad * 2 + 1 || size <= 5.5) break; size -= 0.5; }
      const maxL = Math.max(1, Math.floor((y1 - y0 - pad * 2 + 1) / lh));
      if (lines.length > maxL) { lines = lines.slice(0, maxL); lines[maxL - 1] += '…'; warnings.push('Some long text was cut short to fit its box.'); }
      lines.forEach((ln, i) => page.drawText(ln, { x: x0 + pad, y: H - y0 - pad - size * 0.78 - i * lh, size, font, color: ink }));
    }
    function tick(page, box) {
      const [x0, y0, x1, y1] = box; const w = x1 - x0, h = y1 - y0;
      const p = (fx, fy) => ({ x: x0 + w * fx, y: H - (y0 + h * fy) });
      page.drawLine({ start: p(0.15, 0.55), end: p(0.42, 0.85), thickness: 1.4, color: ink });
      page.drawLine({ start: p(0.42, 0.85), end: p(0.9, 0.1), thickness: 1.4, color: ink });
    }
    function crossOut(page, box) {   // "cross out not applicable"
      const [x0, y0, x1, y1] = box;
      page.drawLine({ start: { x: x0 + 2, y: H - y1 + 2 }, end: { x: x1 - 2, y: H - y0 - 2 }, thickness: 1, color: ink });
      page.drawLine({ start: { x: x0 + 2, y: H - y0 - 2 }, end: { x: x1 - 2, y: H - y1 + 2 }, thickness: 1, color: ink });
    }
    function whiteOut(page, box) {   // hides a grey hint word inside a tiny box before writing over it
      if (overlay) return;           // printing onto paper: the hint is part of the form, leave it
      const [x0, y0, x1, y1] = box;
      page.drawRectangle({ x: x0 + 0.8, y: H - y1 + 0.8, width: x1 - x0 - 1.6, height: y1 - y0 - 1.6, color: rgb(1, 1, 1) });
    }
    const imgCache = {};
    async function embed(url) {
      if (!url || !/^data:image\/(png|jpe?g)/.test(url)) return null;
      if (!imgCache[url]) {
        const data = b64(url.split(',')[1]);
        imgCache[url] = url.startsWith('data:image/png') ? await doc.embedPng(data) : await doc.embedJpg(data);
      }
      return imgCache[url];
    }
    async function image(page, url, box, pad = 1) {
      const im = await embed(url); if (!im) return;
      const [x0, y0, x1, y1] = box; const bw = x1 - x0 - pad * 2, bh = y1 - y0 - pad * 2;
      const s = Math.min(bw / im.width, bh / im.height);
      const w = im.width * s, h = im.height * s;
      page.drawImage(im, { x: x0 + pad + (bw - w) / 2, y: H - y0 - pad - h - (bh - h) / 2, width: w, height: h });
    }
    async function images(page, list, box) {
      list = (list || []).filter(Boolean); if (!list.length) return;
      const [x0, y0, x1, y1] = box; const n = list.length; const sw = (x1 - x0) / n;
      for (let i = 0; i < n; i++) await image(page, list[i], [x0 + i * sw, y0, x0 + (i + 1) * sw, y1], 4);
    }
    function date(page, iso, box, sl) {
      if (!iso || !/^\d{4}-\d\d-\d\d$/.test(iso)) return;
      const [yy, mm, dd] = iso.split('-');
      T(page, dd, [box[0], box[1], sl[0], box[3]], { align: 'center', pad: 0 });
      T(page, mm, [sl[1], box[1], sl[2], box[3]], { align: 'center', pad: 0 });
      T(page, yy, [sl[3], box[1], box[2], box[3]], { align: 'center', pad: 0 });
    }
    function mwt(page, rows, sp) {
      const list = (rows || []).filter(r => r && (r.s || r.m || r.speed));
      if (list.length > sp.ys.length) warnings.push(`Only ${sp.ys.length} Minimum Warning Time calculation row(s) fit on the form; record the rest in Notes or the PO Diary.`);
      list.slice(0, sp.ys.length).forEach((r, i) => {
        const [y0, y1] = sp.ys[i];
        const put = (val, [x0, unit]) => { if (val === '' || val == null || Number.isNaN(val)) return; T(page, String(val), [x0, y0, unit - 1, y1], { align: 'right', pad: 1 }); };
        const s = parseFloat(r.s), m = parseFloat(r.m), v2 = parseFloat(r.speed);
        put(r.s, sp.S); put(r.m, sp.M); put(r.speed, sp.SP);
        if (!isNaN(s) && !isNaN(m)) { const t = s + m + 10; put(t, sp.MWT); if (!isNaN(v2)) put(Math.ceil(t * v2 / 3.6), sp.D); }
      });
    }
    const arr = k => Array.isArray(v[k]) ? v[k] : [];
    const STD_SL = [471, 476, 506, 511];
    async function addCopies(idx, count) {   // extra continuation pages (copied from the still-blank page)
      if (count <= 0) return [];
      if (overlay) return Array.from({ length: count }, () => doc.addPage([595.28, 841.89]));
      const copies = await doc.copyPages(doc, Array(count).fill(idx));
      return copies.map(c => doc.addPage(c));
    }
    const P = () => doc.getPages();

    // Header shared by 015A and 015B
    async function headerAB(p) {
      date(p, v['job.date'], [439, 54, 546, 71], STD_SL);
      T(p, v['job.sigName'], [50, 81, 184, 98]); T(p, v['job.sigPanel'], [219, 81, 320, 98]); T(p, v['job.sigContact'], [387, 81, 500, 98]);
      T(p, v['job.poName'], [50, 118, 184, 134]); await image(p, v['job.poSig'], [219, 118, 340, 134]); T(p, v['job.poContact'], [387, 118, 500, 134]);
      T(p, v['job.poRsw'], [50, 139, 148, 155]); T(p, v['job.poDesig'], [219, 139, 331, 155]); T(p, v['job.duration'], [452, 139, 546, 155]);
      T(p, v['job.wsName'], [160, 160, 546, 177]);
    }

    // ---------- forms ----------
    if (formId === '017') {
      const size = 8.5, noteW = 546 - 163 - 6, lines = [];
      for (const e of arr('017.log')) {
        const t = clean(e.n);
        const ls = t ? wrap(t, size, noteW) : [''];
        ls.forEach((ln, i) => lines.push({ d: i ? '' : e.d, t: i ? '' : e.t, n: ln }));
      }
      const per = 43, need = Math.max(2, Math.ceil(lines.length / per));
      await addCopies(1, need - 2);
      const pages = P();
      lines.forEach((ln, i) => {
        const pi = Math.floor(i / per), r = i % per, page = pages[pi];
        const y0 = (pi === 0 ? 70.1 : 69.6) + r * 16.7, y1 = y0 + 16.7;
        if (ln.d) T(page, ln.d.split('-').reverse().join('/'), [50.3, y0, 106.6, y1], { align: 'center', pad: 1, size });
        if (ln.t) T(page, ln.t, [106.6, y0, 163, y1], { align: 'center', pad: 1, size });
        T(page, ln.n, [163, y0, 546, y1], { size, pad: 3 });
      });
    }

    else if (formId === '014') {
      const parts = arr('014.participants'), per = 24;
      const extra = Math.max(0, Math.ceil(parts.length / per) - 1);
      await addCopies(1, extra);
      const pages = P(), p = pages[0];
      date(p, v['job.date'], [439, 58, 546, 74], [471, 476, 505, 511]);
      T(p, v['job.poName'], [50, 85, 184, 101]); await image(p, v['job.poSig'], [218, 85, 340, 101]); T(p, v['job.poContact'], [387, 85, 500, 101]);
      T(p, v['014.location'], [105, 106, 546, 123]);
      T(p, v['014.scope'], [105, 127, 546, 144]);
      T(p, v['014.protection'], [125, 148, 374, 165]);
      const ys = [211, 257, 302, 347, 393, 438, 483, 528, 574, 619, 664, 710, 755];
      const hz = arr('014.hazards').filter(r => r && (r.hazard || r.control || r.person));
      const first = hz.length && /approaching rail traffic/i.test(hz[0].hazard || '') ? 0 : 1;
      if (hz.length + first > 12) warnings.push('Only 12 hazards fit on NRF 014; the extra ones are not on the PDF.');
      hz.slice(0, 12 - first).forEach((r, i) => {
        const k = i + first, y0 = ys[k], y1 = ys[k + 1];
        if (k > 0) TA(p, r.hazard, [50, y0, 249, y1]);
        TA(p, r.control, [249, y0, 448, y1]);
        TA(p, r.person, [448, y0, 544, y1]);
      });
      if (v['014.finalInspection']) tick(p, [49, 766, 67, 781]);
      const p2 = pages[1];
      T(p2, v['job.wsName'], [44, 81, 178, 98]); await image(p2, v['014.wsSig'], [212, 81, 334, 98]); T(p2, v['014.wsContact'], [381, 81, 494, 98]);
      if (v['014.wsAck']) tick(p2, [70, 104, 90, 119]);
      for (let i = 0; i < parts.length; i++) {
        const r = parts[i], pg = i < per ? pages[1] : pages[2 + Math.floor(i / per) - 1], k = i % per;
        const y0 = 285 + k * 21.17, y1 = y0 + 21.17;
        T(pg, r.name, [52, y0, 228, y1]); await image(pg, r.sig, [228, y0, 404, y1], 1.5);
        T(pg, r.time, [404, y0, 475, y1], { align: 'center' }); T(pg, r.amend, [475, y0, 546, y1], { align: 'center' });
      }
    }

    else if (formId === '015A') {
      const p = P()[0];
      await headerAB(p);
      const opts = ['LPA', 'TOA', 'Work within a Maintenance Centre or stabling yard'];
      const boxes = [[187, 181, 215, 198], [215, 181, 242, 198], [242, 181, 434, 198]];
      if (v['015A.prot']) opts.forEach((o, i) => { if (o !== v['015A.prot']) crossOut(p, boxes[i]); });
      T(p, v['job.typeOfWork'], [101, 203, 546, 219]);
      T(p, v['job.lines'], [88, 252, 512, 269]); T(p, v['job.between'], [95, 274, 304, 290]); T(p, v['job.and'], [326, 274, 536, 290]);
      TA(p, v['015A.notes'], [50, 319, 546, 352]);
      await images(p, v['015A.diagram'], [50, 372, 546, 806]);
    }

    else if (formId === '015B') {
      const p = P()[0];
      await headerAB(p);
      T(p, v['job.typeOfWork'], [101, 181, 546, 198]);
      T(p, v['job.lines'], [87, 229, 512, 246]); T(p, v['job.between'], [95, 251, 304, 267]); T(p, v['job.and'], [325, 251, 536, 267]);
      if (v['015B.register']) tick(p, [320, 293, 331, 303]);
      const wm = arr('015B.warning');
      if (wm.length) ['Whistle', 'Horn', 'Voice', 'Other'].forEach((o, i) => { if (!wm.includes(o)) crossOut(p, [[51, 322, 168, 339], [177, 322, 294, 339], [303, 322, 420, 339], [429, 322, 546, 339]][i]); });
      T(p, v['015B.speed'], [133, 358, 164, 375], { align: 'right', pad: 1 });
      T(p, v['015B.nLook'], [151, 379, 179, 396], { align: 'center' });
      T(p, v['015B.lookPos1'], [231, 379, 272, 395], { align: 'right', pad: 1 }); T(p, v['015B.lookPos2'], [310, 379, 351, 395], { align: 'right', pad: 1 });
      T(p, v['015B.nAdd'], [151, 404, 179, 421], { align: 'center' });
      T(p, v['015B.addPos1'], [231, 404, 272, 421], { align: 'right', pad: 1 }); T(p, v['015B.addPos2'], [310, 404, 351, 421], { align: 'right', pad: 1 });
      mwt(p, v['015B.mwt'], { ys: [[439, 455], [455, 472], [472, 488], [488, 505]], S: [50, 78], M: [106, 133], MWT: [305, 333], SP: [352, 384], D: [413, 442] });
      T(p, v['015B.safeLook'], [93, 550, 546, 567]); T(p, v['015B.safeWork'], [85, 571, 546, 588]);
      if (v['015B.briefed']) tick(p, [291, 593, 301, 603]);
      TA(p, v['015B.notes'], [50, 622, 546, 655]);
      await images(p, v['015B.diagram'], [50, 675, 546, 806]);
    }

    else if (formId === '015C') {
      const [p, p2] = P();
      date(p, v['job.date'], [439, 54, 546, 71], STD_SL);
      T(p, v['job.poName'], [67, 84, 196, 100]); await image(p, v['job.poSig'], [230, 84, 345, 100]); T(p, v['job.poContact'], [393, 84, 500, 100]);
      T(p, v['job.poRsw'], [67, 105, 160, 122]); T(p, v['job.poDesig'], [230, 105, 337, 122]); T(p, v['job.duration'], [458, 105, 546, 122]);
      T(p, v['job.typeOfWork'], [118, 126, 546, 143]);
      T(p, v['job.lines'], [87, 169, 510, 186]);
      T(p, v['015C.fromSig'], [87, 190, 280, 209]); T(p, v['015C.toSig'], [319, 190, 484, 209]);
      const pu = arr('015C.protUsed');
      if (pu.length) ['Signal/s at STOP with blocking facilities applied', 'Removal of ESML/EOL key', 'Points secured', 'Lookout'].forEach((o, i) => { if (!pu.includes(o)) crossOut(p, [[67, 233, 180, 258], [189, 233, 302, 258], [311, 233, 424, 258], [433, 233, 546, 258]][i]); });
      mwt(p, v['015C.mwt'], { ys: [[274, 291], [291, 307]], S: [67, 95], M: [123, 150], MWT: [322, 350], SP: [369, 387], D: [415, 442] });
      if (v['015C.other1'] && !/^nil\.?$/i.test(v['015C.other1'])) T(p, v['015C.other1'], [239, 336, 330, 353]);
      T(p, v['015C.other2'], [397, 336, 488, 353]);
      if (v['015C.entry']) tick(p, [412, 365, 422, 375]);
      T(p, v['015C.lastTraffic'], [163, 383, 259, 400]); T(p, v['015C.lastLoc'], [401, 383, 512, 400]);
      if (v['015C.noApproach']) tick(p, [360, 406, 370, 417]);
      T(p, v['015C.authName'], [67, 446, 196, 462]); T(p, v['015C.authPanel'], [225, 446, 321, 462]);
      T(p, v['015C.authTime'], [383, 446, 448, 462]);
      date(p, v['015C.authDate'], [467, 446, 546, 462], [489, 494, 515, 520]);
      T(p, v['015C.protNo'], [118, 466, 204, 483]); T(p, v['015C.authNotes'], [233, 466, 546, 482]);
      const blocks = [
        { pg: p, s1: 513, s2: 533, s3: 550, susp: [565, 582], r1: 604, r2: 626, rT: [651, 667], rL: [673, 689], r3: 698, reAt: [716, 733], prot: [737, 754] },
        { pg: p2, s1: 84, s2: 104, s3: 121, susp: [137, 153], r1: 175, r2: 198, rT: [222, 238], rL: [244, 260], r3: 269, reAt: [287, 304], prot: [309, 325] },
        { pg: p2, s1: 452, s2: 473, s3: 490, susp: [505, 522], r1: 543, r2: 566, rT: [590, 607], rL: [613, 629], r3: 638, reAt: [656, 672], prot: [677, 694] }];
      const cyc = arr('015C.cycles').filter(c => c && Object.values(c).some(x => x !== '' && x !== false && x != null));
      if (cyc.length > 9) warnings.push('Only 9 suspend / re-establish cycles fit on NRF 015C.');
      cyc.slice(0, 9).forEach((c, i) => {
        const b = blocks[Math.floor(i / 3)], dx = [0, 164.5, 329][i % 3], pg = b.pg;
        const cb = y => [195 + dx, y, 206 + dx, y + 10.5];
        if (c.s1) tick(pg, cb(b.s1)); if (c.s2) tick(pg, cb(b.s2)); if (c.s3) tick(pg, cb(b.s3));
        T(pg, c.suspAt, [128 + dx, b.susp[0], 190 + dx, b.susp[1]]);
        if (c.r1) tick(pg, cb(b.r1)); if (c.r2) tick(pg, cb(b.r2)); if (c.r3) tick(pg, cb(b.r3));
        if (c.rTraffic) { whiteOut(pg, [148 + dx, b.rT[0], 206 + dx, b.rT[1]]); T(pg, c.rTraffic, [148 + dx, b.rT[0], 206 + dx, b.rT[1]]); }
        if (c.rLoc) { whiteOut(pg, [148 + dx, b.rL[0], 206 + dx, b.rL[1]]); T(pg, c.rLoc, [148 + dx, b.rL[0], 206 + dx, b.rL[1]]); }
        T(pg, c.reAt, [140 + dx, b.reAt[0], 190 + dx, b.reAt[1]]);
        T(pg, c.rProt, [109 + dx, b.prot[0], 206 + dx, b.prot[1]]);
      });
      TA(p2, v['015C.cycleNotes'], [50, 349, 546, 421]);
      if (v['015C.end1']) tick(p, [171, 782, 181, 792]);
      if (v['015C.end2']) tick(p, [307, 782, 317, 792]);
      if (v['015C.end3']) tick(p, [409, 782, 419, 792]);
      T(p, v['015C.endAt'], [476, 779, 530, 795]);
    }

    else if (formId === '015D') {
      const tr = arr('015D.traffic'), per = 35;
      await addCopies(1, Math.max(0, Math.ceil(tr.length / per) - 1));
      const pages = P(), p = pages[0];
      if (v['015D.kind'] === 'TWA') tick(p, [208, 58, 219, 69]);
      if (v['015D.kind'] === 'Signal Key Switch Blocking') tick(p, [253, 58, 264, 69]);
      date(p, v['job.date'], [439, 54, 546, 71], STD_SL);
      T(p, v['job.poName'], [50, 80, 184, 97]); await image(p, v['job.poSig'], [218, 80, 340, 97]); T(p, v['job.poContact'], [386, 80, 500, 97]);
      T(p, v['job.poRsw'], [50, 102, 148, 118]); T(p, v['job.poDesig'], [218, 102, 331, 118]); T(p, v['job.duration'], [452, 102, 546, 118]);
      T(p, v['job.wsName'], [158, 123, 546, 139]); T(p, v['job.typeOfWork'], [101, 144, 546, 160]);
      T(p, v['job.lines'], [87, 187, 512, 204]); T(p, v['job.between'], [95, 209, 303, 225]); T(p, v['job.and'], [325, 209, 535, 225]);
      T(p, v['015D.km1f'], [70, 253, 280, 269]); T(p, v['015D.km1t'], [320, 253, 530, 269]);
      T(p, v['015D.km2f'], [70, 274, 280, 290]); T(p, v['015D.km2t'], [320, 274, 530, 290]);
      const sigs = String(v['015D.sigs'] || '').split(/\s*(?:,|;|\band\b|\s{2,})\s*/i).map(s => s.trim()).filter(Boolean);
      if (sigs.length > 8) warnings.push('Only 8 signals fit in Signal protection.');
      const sx = [50, 113, 175, 238, 300, 363, 425, 488];
      sigs.slice(0, 8).forEach((s, i) => T(p, s, [sx[i], 314, sx[i] + 38, 330], { pad: 2 }));
      mwt(p, v['015D.mwt'], { ys: [[348, 364]], S: [50, 77], M: [105, 133], MWT: [304, 332], SP: [351, 369], D: [398, 425] });
      const hs = arr('015D.hs');
      hs.slice(0, 8).forEach((r, i) => { const y0 = 403 + i * 16.65, y1 = y0 + 16.65; T(p, r.name, [68, y0, 188, y1]); T(p, r.loc, [219, y0, 512, y1]); });
      T(p, v['015D.lastTraffic'], [147, 554, 239, 571]); T(p, v['015D.lastLoc'], [385, 554, 496, 571]);
      if (v['015D.noApproach']) tick(p, [343, 577, 354, 588]);
      T(p, v['job.sigName'], [51, 608, 184, 625]); T(p, v['job.sigPanel'], [217, 608, 343, 625]); T(p, v['job.sigContact'], [385, 608, 499, 625]);
      TA(p, v['015D.notes'], [50, 643, 546, 677]);
      await images(p, v['015D.diagram'], [50, 696, 546, 793]);
      const cx = [73, 129, 185, 242, 298, 355, 411, 467, 524], keys = ['id', 'arr', 'dep', 'sks', 'speed', 'clrWs', 'clrSig', 'prot'];
      tr.forEach((r, i) => {
        const pg = pages[1 + Math.floor(i / per)], k = i % per, y0 = 176 + k * 16.75, y1 = y0 + 16.75;
        keys.forEach((key, c) => T(pg, r[key], [cx[c], y0, cx[c + 1], y1], { align: 'center', pad: 1 }));
      });
    }

    return { bytes: await doc.save(), warnings: [...new Set(warnings)], overlay };
  }

  G.NRFFill = { fill, EXPECT_PAGES };
})(typeof window !== 'undefined' ? window : globalThis);
