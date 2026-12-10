/* BookPress module: epub — EPUB 2/3 package builder with a dependency-free ZIP writer.
   Every file is stored uncompressed (STORED), which the EPUB spec allows and Kindle
   accepts; the first entry must be "mimetype" and must be stored. No third-party ZIP
   library is vendored: the local ZIP writer is ~90 lines and self-contained. */

/* ---- CRC32 (IEEE 802.3, same polynomial as fflate) ---- */
var CRCT = (function () {
  var t = new Int32Array(256);
  for (var i = 0; i < 256; ++i) {
    var c = i, k = 9;
    while (--k) c = ((c & 1) && -306674912) ^ (c >>> 1);
    t[i] = c;
  }
  return t;
})();

function crc32(data) {
  var c = -1;
  for (var i = 0; i < data.length; ++i) c = CRCT[(c & 255) ^ data[i]] ^ (c >>> 8);
  return ~c >>> 0;
}

function strToU8(s) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
  var s2 = encodeURIComponent(s);
  var out = new Uint8Array(s2.length);
  for (var i = 0; i < s2.length; i++) {
    if (s2[i] !== '%') out[i] = s2.charCodeAt(i);
    else out[i] = parseInt(s2.substr(i + 1, 2), 16), (i += 2);
  }
  return out;
}

/* Minimal ZIP (STORED). entries = [{ name: string, data: Uint8Array }]. */
function zipStored(entries) {
  var locals = [], central = [], offset = 0;
  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    var name = strToU8(e.name);
    var crc = crc32(e.data);
    var size = e.data.length;
    var lh = new Uint8Array(30 + name.length);
    var v = new DataView(lh.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x800, true);
    v.setUint16(8, 0, true);
    v.setUint16(10, 0, true);
    v.setUint16(12, 0, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, size, true);
    v.setUint32(22, size, true);
    v.setUint16(26, name.length, true);
    v.setUint16(28, 0, true);
    lh.set(name, 30);
    locals.push(lh, e.data);
    var cd = new Uint8Array(46 + name.length);
    var w = new DataView(cd.buffer);
    w.setUint32(0, 0x02014b50, true);
    w.setUint16(4, 20, true);
    w.setUint16(6, 20, true);
    w.setUint16(8, 0x800, true);
    w.setUint16(10, 0, true);
    w.setUint16(12, 0, true);
    w.setUint16(14, 0, true);
    w.setUint32(16, crc, true);
    w.setUint32(20, size, true);
    w.setUint32(24, size, true);
    w.setUint16(28, name.length, true);
    w.setUint32(42, offset, true);
    cd.set(name, 46);
    central.push(cd);
    offset += lh.length + size;
  }
  var cdSize = 0;
  central.forEach((c) => (cdSize += c.length));
  var cdAll = new Uint8Array(cdSize);
  var cdOff = 0;
  central.forEach((c) => { cdAll.set(c, cdOff); cdOff += c.length; });
  var eocd = new Uint8Array(22);
  var z = new DataView(eocd.buffer);
  z.setUint32(0, 0x06054b50, true);
  z.setUint16(4, 0, true);
  z.setUint16(6, 0, true);
  z.setUint16(8, entries.length, true);
  z.setUint16(10, entries.length, true);
  z.setUint32(12, cdSize, true);
  z.setUint32(16, offset, true);
  z.setUint16(20, 0, true);
  return new Blob(locals.concat([cdAll]).concat([eocd]), { type: 'application/epub+zip' });
}

function escXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function slug(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chapter';
}

/* Convert a chapter body (plain text or minimal markdown) into XHTML. */
function bodyToXhtml(body) {
  var raw = String(body == null ? '' : body);
  var lines = raw.split(/\r?\n/);
  var out = [];
  var para = [];
  var flush = function () {
    if (para.length) {
      out.push('<p>' + para.map(escXml).join(' ') + '</p>');
      para = [];
    }
  };
  for (var i = 0; i < lines.length; i++) {
    var t = lines[i].replace(/^\s+/, '').replace(/\s+$/, '');
    var h = /^#{1,3}\s+(.*)$/.exec(t);
    if (h) {
      flush();
      out.push('<h2>' + escXml(h[1]) + '</h2>');
    } else if (!t) {
      flush();
    } else {
      para.push(t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'));
    }
  }
  flush();
  return out.join('\n');
}

function dateToken(d) {
  var dt = d || new Date();
  var m = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  return String(dt.getFullYear()).slice(2) + String(dt.getMonth() + 1).padStart(2, '0') +
    String(dt.getDate()).padStart(2, '0');
}

/* Build an EPUB from metadata + chapters.
   meta = { title, author, lang?, publisher?, identifier?, description? }
   chapters = [{ title, body }] -> XHTML files + OPF manifest + nav + ncx. */
export function buildEpub(meta, chapters) {
  meta = meta || {};
  chapters = (chapters || []).filter((c) => c && (c.body || c.title));
  var id = meta.identifier || 'urn:uuid:' + slug(meta.title) + '-' + Date.now();
  var lang = meta.lang || 'en';
  var files = [];

  files.push({ name: 'mimetype', data: strToU8('application/epub+zip') });
  files.push({
    name: 'META-INF/container.xml',
    data: strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n')
  });

  var styles = '@page{margin:1.5em;} body{font-family:Georgia,serif;line-height:1.5;color:#1a1a1a;} ' +
    'h1,h2{font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;line-height:1.2;margin-top:1.4em;} ' +
    'h1{font-size:1.5em;} h2{font-size:1.2em;} p{margin:0.8em 0;} ';
  files.push({ name: 'OEBPS/styles.css', data: strToU8(styles) });

  var manifest = [];
  var nav = [];
  var ncx = [];

  if (chapters.length) {
    chapters.forEach((c, i) => {
      var n = i + 1;
      var fn = 'OEBPS/chapter-' + n + '.xhtml';
      var doc = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head>' +
        '<title>' + escXml(c.title || 'Chapter ' + n) + '</title>' +
        '<link rel="stylesheet" type="text/css" href="styles.css"/></head><body><h1>' +
        escXml(c.title || 'Chapter ' + n) + '</h1>' +
        bodyToXhtml(c.body) + '</body></html>';
      files.push({ name: fn, data: strToU8(doc) });
      manifest.push('<item id="ch' + n + '" href="chapter-' + n + '.xhtml" media-type="application/xhtml+xml"/>');
      nav.push('<li><a href="chapter-' + n + '.xhtml">' + escXml(c.title || 'Chapter ' + n) + '</a></li>');
      ncx.push('<navPoint id="navpoint-' + n + '" playOrder="' + (n + 1) + '"><navLabel><text>' +
        escXml(c.title || 'Chapter ' + n) + '</text></navLabel><content src="chapter-' + n + '.xhtml"/></navPoint>');
    });
  }

  var cover = 'OEBPS/cover.xhtml';
  files.push({
    name: cover,
    data: strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head>' +
      '<title>' + escXml(meta.title || '') + '</title><link rel="stylesheet" type="text/css" href="styles.css"/></head><body>' +
      '<h1>' + escXml(meta.title || '') + '</h1>' +
      (meta.author ? '<p><em>' + escXml(meta.author) + '</em></p>' : '') +
      '</body></html>')
  });
  manifest.unshift('<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>');
  nav.unshift('<li><a href="cover.xhtml">' + escXml(meta.title || '') + '</a></li>');
  ncx.unshift('<navPoint id="navpoint-cover" playOrder="1"><navLabel><text>' + escXml(meta.title || '') +
    '</text></navLabel><content src="cover.xhtml"/></navPoint>');

  files.push({
    name: 'OEBPS/toc.ncx',
    data: strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">' +
      '<head><meta name="dtb:uid" content="' + escXml(id) + '"/><meta name="dtb:depth" content="1"/>' +
      '<meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>' +
      '<docTitle><text>' + escXml(meta.title || '') + '</text></docTitle>' +
      (meta.author ? '<docAuthor><text>' + escXml(meta.author) + '</text></docAuthor>' : '') +
      '<navMap>' + ncx.join('') + '</navMap></ncx>\n')
  });
  manifest.unshift('<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>');

  files.push({
    name: 'OEBPS/nav.xhtml',
    data: strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head>' +
      '<title>Contents</title><link rel="stylesheet" type="text/css" href="styles.css"/></head><body>' +
      '<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>' + nav.join('') + '</ol></nav>' +
      '</body></html>')
  });
  manifest.unshift('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>');

  files.push({
    name: 'OEBPS/content.opf',
    data: strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">' +
      '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">' +
      '<dc:identifier id="uid">' + escXml(id) + '</dc:identifier>' +
      '<dc:title>' + escXml(meta.title || '') + '</dc:title>' +
      (meta.author ? '<dc:creator>' + escXml(meta.author) + '</dc:creator>' : '') +
      '<dc:language>' + escXml(lang) + '</dc:language>' +
      (meta.publisher ? '<meta property="publisher">' + escXml(meta.publisher) + '</meta>' : '') +
      (meta.description ? '<dc:description>' + escXml(meta.description) + '</dc:description>' : '') +
      '</metadata><manifest>' + manifest.join('') + '</manifest>' +
      '<spine toc="ncx"><itemref idref="cover"/><itemref idref="nav"/>' +
      chapters.map((c, i) => '<itemref idref="ch' + (i + 1) + '"/>').join('') +
      '</spine></package>\n')
  });

  return { blob: zipStored(files), files: files.map((f) => f.name), chapters: chapters.length };
}

export const MODULE = {
  id: 'epub',
  title: 'EPUB',
  order: 80,
  async init() { return { supported: true }; },
  render(el) {
    el.innerHTML = '<div class="panel narrow"><h2>EPUB</h2><p class="muted small">EPUB 2/3 packages are built locally in your browser. No servers, no accounts, no telemetry.</p></div>';
  }
};