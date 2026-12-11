/* BookPress business module: manuscript to EPUB / KDP publishing workbench.
   Flow: edit manuscript (title/author/chapters) → Gemini BYOK polish suggestions (mark,
   not rewrite) → build EPUB 3 locally → KDP pre-flight check → save to IndexedDB.
   Factory module contract: MODULE = { id, title, order, init(ctx), render(el) }.
   Manual (EPUB export) and AI limits are soft (localStorage, resettable by clearing storage). */
import { makeLimit } from './limit.js';
import { buildEpub } from './epub.js';

export const MODULE = {
  id: 'book',
  title: 'Manuscript',
  order: 70,
  async init(ctx) {
    const api = makeBook(ctx.config, ctx);
    ctx.book = api;
    return api;
  },
  render(el) { el.__api.render(el); }
};

export function makeBook(config, ctx) {
  const cfg = config || {};
  const exportLimit = makeLimit({ prefix: cfg.limitPrefix || 'bookpress_export_', max: cfg.exportMax || 1 });
  const aiLimit = (ctx && ctx.limit) || makeLimit({ prefix: 'bookpress_ai_', max: 20 });
  let current = { title: '', author: '', language: 'en', publisher: '', description: '', chapters: [] };
  let activeChapter = 0;
  let lastSuggestions = [];

  const LANGS = ['en', 'es', 'fr', 'de', 'it', 'pt'];
  const POLISH_PROMPT = 'You are a developmental editor. Given a manuscript chapter, suggest a few short, specific improvements (grammar, pacing, clarity). Respond with JSON only: {"suggestions":["..."]}. Do not rewrite the chapter; only suggest. JSON only.';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function nowIso() { return new Date().toISOString(); }
  function words() { return (current.chapters || []).reduce((a, c) => a + String(c.body || '').trim().split(/\s+/).filter(Boolean).length, 0); }
  function rowWords(r) { return (r && r.chapters || []).reduce((a, c) => a + String(c.body || '').trim().split(/\s+/).filter(Boolean).length, 0); }

  async function list() {
    const rows = await ctx.db.getAll('manuscripts');
    return rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  async function save() {
    const rec = Object.assign({}, current, { createdAt: nowIso(), updatedAt: nowIso(), words: words() });
    return ctx.db.add('manuscripts', rec);
  }

  async function remove(id) { return ctx.db.remove('manuscripts', id); }

  async function polish(opts) {
    opts = opts || {};
    if (!ctx.pro.isPro() && !aiLimit.canUse()) {
      return { ok: false, error: 'AI polish limit reached for this month (up to ' + aiLimit.max + '). Pro removes the limit.' };
    }
    const ch = (current.chapters || [])[activeChapter] || { title: '', body: '' };
    if (opts.mock) {
      aiLimit.recordUsage();
      return { ok: true, data: { suggestions: ['Consider a short transition at the start of this chapter.', 'The dialogue in the middle could be tightened by one line.', 'The closing paragraph reads well; keep it.'] } };
    }
    const key = (ctx.settings && ctx.settings.getKey()) || '';
    const inputText = POLISH_PROMPT + '\n\nChapter: ' + ch.title + '\n\n' + (ch.body || '');
    const r = await ctx.gemini.extract(inputText, { apiKey: key, provider: 'gemini' });
    if (!r.ok) return r;
    const data = r.data || {};
    if (!Array.isArray(data.suggestions)) return { ok: false, error: 'Polish did not return suggestions. Try again.' };
    aiLimit.recordUsage();
    return { ok: true, data };
  }

  function check() {
    const totalWords = words();
    const checks = [
      { label: 'Title and author set', ok: !!(current.title && current.author) },
      { label: 'At least one chapter', ok: (current.chapters || []).length >= 1 },
      { label: 'Total word count 5,000+ (novella-ish)', ok: totalWords >= 5000 },
      { label: 'Language set', ok: !!current.language }
    ];
    return { checks, totalWords, pass: checks.every((c) => c.ok) };
  }

  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function exportEpub() {
    if (!ctx.pro.isPro() && !exportLimit.canUse()) {
      return { ok: false, error: 'EPUB export limit reached for this month (up to ' + exportLimit.max + '). Pro removes the limit.' };
    }
    if (!current.title) return { ok: false, error: 'Set a title first.' };
    if (!(current.chapters || []).length) return { ok: false, error: 'Add at least one chapter first.' };
    const res = buildEpub({
      title: current.title,
      author: current.author,
      lang: current.language,
      publisher: current.publisher || 'BookPress',
      description: current.description
    }, current.chapters);
    const slug = (current.title || 'book').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'book';
    downloadBlob(res.blob, slug + '.epub');
    exportLimit.recordUsage();
    return { ok: true, chapters: res.chapters, files: res.files.length };
  }

  function render(el) {
    el.innerHTML =
      '<div class="panel narrow">' +
        '<h2>Manuscript</h2>' +
        '<div class="row between"><p class="muted small" data-x="limits"></p>' +
        '<button class="ghost" data-x="upgrade">Upgrade to Pro ($24)</button></div>' +
      '</div>' +
      '<div class="panel narrow add-form">' +
        '<h3>Book</h3>' +
        '<div class="grid2">' +
          '<label><span>Title</span><input data-x="title" placeholder="The Quiet Harbor" /></label>' +
          '<label><span>Author</span><input data-x="author" placeholder="Jane Doe" /></label>' +
        '</div>' +
        '<div class="grid2">' +
          '<label><span>Language</span><select data-x="language">' + LANGS.map((l) => '<option value="' + l + '">' + l + '</option>').join('') + '</select></label>' +
          '<label><span>Publisher</span><input data-x="publisher" placeholder="Self" /></label>' +
        '</div>' +
        '<label><span>Description</span><input data-x="description" placeholder="A quiet coastal novel about..." /></label>' +
        '<div class="row"><button class="ghost" data-x="addChapter">Add chapter</button>' +
        '<button class="primary" data-x="export">Export EPUB</button>' +
        '<button class="ghost" data-x="save">Save manuscript</button></div>' +
        '<p class="muted small" data-x="status">Edit chapters below, polish with AI (your own key), then Export EPUB (built locally).</p>' +
      '</div>' +
      '<div class="panel narrow">' +
        '<div class="row between"><h3>Chapters</h3><p class="muted small" data-x="count"></p></div>' +
        '<div data-x="chapters"></div>' +
      '</div>' +
      '<div class="panel narrow">' +
        '<div class="row between"><h3 data-x="chTitle">Chapter</h3>' +
        '<div><button class="ghost" data-x="polish">AI polish</button>' +
        '<button class="ghost" data-x="delChapter">Delete chapter</button>' +
        '<label class="inline"><input data-x="mock" type="checkbox" /> Mock (offline test)</label></div></div>' +
        '<label><span>Chapter title</span><input data-x="chName" /></label>' +
        '<label><span>Body (Markdown / plain text)</span><textarea data-x="chBody" rows="10"></textarea></label>' +
        '<div data-x="suggestions"></div>' +
      '</div>' +
      '<div class="panel narrow"><h3>KDP pre-flight</h3><div data-x="check"></div></div>' +
      '<div class="panel narrow"><h3>Saved manuscripts</h3><div data-x="list"></div></div>';

    const q = (x) => el.querySelector('[data-x="' + x + '"]');
    const upgradeBtn = el.querySelector('[data-x="upgrade"]');
    if (upgradeBtn) upgradeBtn.addEventListener('click', () => ctx.pro && ctx.pro.openCheckout());
    const renderLimits = () => {
      q('limits').textContent = 'Free limits this month — EPUB export: ' + exportLimit.remaining() + '/' + exportLimit.max +
        ' · AI polish: ' + aiLimit.remaining() + '/' + aiLimit.max + '.';
    };
    const syncForm = () => {
      q('title').value = current.title || '';
      q('author').value = current.author || '';
      q('language').value = current.language || 'en';
      q('publisher').value = current.publisher || '';
      q('description').value = current.description || '';
      const ch = (current.chapters || [])[activeChapter] || { title: '', body: '' };
      q('chName').value = ch.title || '';
      q('chBody').value = ch.body || '';
      q('chTitle').textContent = 'Chapter ' + (activeChapter + 1) + (ch.title ? ' — ' + ch.title : '');
      q('count').textContent = (current.chapters || []).length + ' chapter(s) · ' + words() + ' words';
    };
    const renderChapters = () => {
      const box = q('chapters');
      const chapters = current.chapters || [];
      if (!chapters.length) { box.innerHTML = '<p class="empty">No chapters yet. Add one above.</p>'; return; }
      box.innerHTML = '<div class="row" style="flex-wrap:wrap">' +
        chapters.map((c, i) => '<button class="chip' + (i === activeChapter ? ' active' : '') + '" data-ch="' + i + '">' +
          (c.title || 'Chapter ' + (i + 1)) + '</button>').join('') + '</div>';
      box.querySelectorAll('[data-ch]').forEach((b) => b.addEventListener('click', () => {
        activeChapter = Number(b.dataset.ch); syncForm(); renderChapters();
      }));
    };
    const renderCheck = () => {
      const r = check();
      q('check').innerHTML = '<ul>' + r.checks.map((c) => '<li>' + (c.ok ? '✅' : '⬜') + ' ' + esc(c.label) + '</li>').join('') + '</ul>' +
        '<p class="muted small">Total: ' + r.totalWords + ' words · ' + (r.pass ? 'Ready for KDP.' : 'Not ready yet.') + '</p>';
    };
    const renderList = async () => {
      const rows = await list();
      const box = q('list');
      if (!rows.length) { box.innerHTML = '<p class="empty">No saved manuscripts.</p>'; return; }
      box.innerHTML = '<div class="table-wrap"><table class="mini"><thead><tr>' +
        '<th>Title</th><th>Author</th><th>Words</th><th></th></tr></thead><tbody>' +
        rows.map((r) => '<tr><td>' + esc(r.title) + '</td><td>' + esc(r.author) + '</td><td>' + (Number(r.words) || rowWords(r)) + '</td>' +
          '<td><button class="btn-inline" data-load="' + r.id + '">Load</button>' +
          '<button class="btn-inline danger" data-del="' + r.id + '">Delete</button></td></tr>').join('') +
        '</tbody></table></div>';
      box.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', async () => {
        const r = await ctx.db.get('manuscripts', Number(b.dataset.load));
        if (!r) return;
        current = Object.assign({ title: '', author: '', language: 'en', publisher: '', description: '', chapters: [] }, r, { chapters: (r.chapters || []).slice() });
        activeChapter = 0; syncForm(); renderChapters(); renderCheck();
      }));
      box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('Delete this manuscript?')) return;
        await remove(Number(b.dataset.del)); renderList();
      }));
    };

    ['title', 'author', 'language', 'publisher', 'description'].forEach((f) => {
      q(f).addEventListener('change', () => { current[f] = q(f).value; });
    });
    q('chName').addEventListener('change', () => {
      const ch = (current.chapters || [])[activeChapter];
      if (ch) { ch.title = q('chName').value; renderChapters(); syncForm(); }
    });
    q('chBody').addEventListener('input', () => {
      const ch = (current.chapters || [])[activeChapter];
      if (ch) { ch.body = q('chBody').value; q('count').textContent = (current.chapters || []).length + ' chapter(s) · ' + words() + ' words'; renderCheck(); }
    });
    q('addChapter').addEventListener('click', () => {
      current.chapters = current.chapters || [];
      current.chapters.push({ title: 'Chapter ' + (current.chapters.length + 1), body: '' });
      activeChapter = current.chapters.length - 1;
      syncForm(); renderChapters(); renderCheck();
    });
    q('delChapter').addEventListener('click', () => {
      current.chapters.splice(activeChapter, 1);
      activeChapter = Math.max(0, Math.min(activeChapter, (current.chapters || []).length - 1));
      syncForm(); renderChapters(); renderCheck();
    });
    q('polish').addEventListener('click', async () => {
      const ch = (current.chapters || [])[activeChapter];
      if (!ch) { q('status').textContent = 'Add a chapter first.'; return; }
      const mock = !!(q('mock') && q('mock').checked);
      q('status').textContent = mock ? 'Polishing (mock)...' : 'Polishing…';
      const r = await polish({ mock });
      if (!r.ok) { q('status').textContent = r.error; return; }
      lastSuggestions = r.data.suggestions || [];
      q('suggestions').innerHTML = '<h4>Suggestions (mark, not rewrite)</h4><ul>' +
        lastSuggestions.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ul>';
      q('status').textContent = 'Polish done (' + lastSuggestions.length + ' suggestions).';
      renderLimits();
    });
    q('export').addEventListener('click', async () => {
      q('status').textContent = 'Building EPUB...';
      const r = await exportEpub();
      if (!r.ok) { q('status').textContent = r.error; return; }
      q('status').textContent = 'EPUB built locally (' + r.chapters + ' chapters, ' + r.files + ' entries).';
      renderLimits();
    });
    q('save').addEventListener('click', async () => {
      await save();
      q('status').textContent = 'Manuscript saved to device.';
      renderList();
    });
    renderLimits();
    syncForm();
    renderChapters();
    renderCheck();
    renderList();
  }

  return { list, save, remove, polish, check, exportEpub, render };
}
