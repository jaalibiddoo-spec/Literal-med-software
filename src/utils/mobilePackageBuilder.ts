import JSZip from 'jszip';
import type { DocumentProject, GeneratedBook } from '../types/studio';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export interface MobileLibraryItem {
  id: string;
  kind: 'book' | 'document' | 'starter';
  title: string;
  subtitle: string;
  language: string;
  chapters: Array<{
    title: string;
    paragraphs: string[];
  }>;
}

const STARTER_OROMO_ITEMS: MobileLibraryItem[] = [
  {
    id: 'starter-om-mammaaksa',
    kind: 'starter',
    title: 'Mammaaksa fi Oduu Durii (Oromo Wisdom)',
    subtitle: 'Afaan Oromoo Qubee · Native Reader',
    language: 'om',
    chapters: [
      {
        title: 'Boqonnaa 1 · Oduu fi Mammaaksa',
        paragraphs: [
          "Harka tokkoon hin rukunnan; walta'iinsi humna guddaa uuma. Namni garaa qulqulluun hojjetu yoomiyyuu ni milkaa'a.",
          "Obsi muka jabaa caala; har'a rakkoon jiraatus boru ifni barii ni dhufa. Dubbiin dhugaa yoo turtes hin baddu.",
          'Barnootni ifa jireenyaati; namni dubbisuu fi barreessuu jaallatu aduu beekumsaa argata. Afaan keenya qabeenya dhaloota hundaa ti.',
          "Bishaan yaa'u hin xuraa'u; hojiin itti fufiinsaan hojjetamu bu'aa gaarii fida. Walgargaarsi aadaa keenya ganamaati.",
        ],
      },
    ],
  },
  {
    id: 'starter-om-buna',
    kind: 'starter',
    title: 'Sirna Buna Danfisuu (Coffee Ceremony)',
    subtitle: 'Cultural Heritage Essay · Afaan Oromoo',
    language: 'om',
    chapters: [
      {
        title: 'Boqonnaa 1 · Aboolii, Toonaa, Barakaa',
        paragraphs: [
          "Biyyi Itoophiyaa burqaa bunaa addunyaa ta'uun beekamti. Bosonni Kafaa, Jimmaa, Wallaggaa fi Harargee sanyii bunaa qulqulluu fi urgaa addaa qabu biqilchu.",
          "Sirni buna danfisuu keessummaa simachuuf, maatii walitti fiduufii fi marii nagaa gaggeessuuf iddoo guddaa qaba. Jalqaba coqorsa jiidhaa afanii, ixaanii fi qumbii aarsuun naannoo urgaa'aa uuma.",
          'Bunni yeroo sadii danfa: inni jalqabaa Aboolii jedhama, inni lammaffaan Toonaa, inni sadaffaan ammoo Barakaa jedhamee eebbaan xumurama.',
        ],
      },
    ],
  },
];

export function buildMobileLibraryItems(
  books: GeneratedBook[],
  projects: DocumentProject[]
): MobileLibraryItem[] {
  const items: MobileLibraryItem[] = [];

  for (const book of books) {
    items.push({
      id: book.id,
      kind: 'book',
      title: book.title,
      subtitle: `${book.genre} · ${book.language.toUpperCase()}`,
      language: book.language === 'trilingual' ? 'om' : book.language,
      chapters: book.chapters.map((ch) => ({
        title: `Ch ${ch.chapterNumber}: ${ch.chapterTitle}`,
        paragraphs: ch.sections.flatMap((s) =>
          s.heading ? [s.heading, ...s.paragraphs] : s.paragraphs
        ),
      })),
    });
  }

  for (const proj of projects) {
    items.push({
      id: proj.id,
      kind: 'document',
      title: proj.title,
      subtitle: `${proj.segments.length} segments · ${proj.primaryLanguage.toUpperCase()}`,
      language: proj.primaryLanguage,
      chapters: [
        {
          title: proj.title,
          paragraphs: proj.segments.map((s) => s.text).filter(Boolean),
        },
      ],
    });
  }

  return [...items, ...STARTER_OROMO_ITEMS];
}

export function buildStandaloneMobileAppHtml(
  books: GeneratedBook[],
  projects: DocumentProject[],
  liveStudioUrl: string,
  options?: { externalManifestHref?: string }
): string {
  const library = buildMobileLibraryItems(books, projects);
  const dataJson = safeJsonForHtmlScript(library);
  const safeUrl = escapeHtml(liveStudioUrl || 'https://ais-pre-y656nznhc4c5w5wq4dorto-955023450528.europe-west2.run.app');
  const manifestLink = options?.externalManifestHref
    ? `<link rel="manifest" href="${escapeHtml(options.externalManifestHref)}" />`
    : '';
  const swRegisterScript = options?.externalManifestHref
    ? `if ('serviceWorker' in navigator) { navigator.serviceWorker.register('./sw.js').catch(function(){}); }`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#0f766e" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="QubeeFidel" />
  ${manifestLink}
  <title>Qubee &amp; Fidel Studio — Offline Mobile Reader</title>
  <style>
    :root {
      --bg: #f8fafc;
      --card: #ffffff;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --accent: #0f766e;
      --accent-soft: #f0fdfa;
    }
    html.dark {
      --bg: #020617;
      --card: #0f172a;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --border: #1e293b;
      --accent: #14b8a6;
      --accent-soft: #042f2e;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      padding-bottom: 84px;
      line-height: 1.65;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      background: var(--card);
      border-bottom: 1px solid var(--border);
    }
    .brand { font-weight: 700; font-size: 16px; white-space: nowrap; }
    main { max-width: 720px; margin: 0 auto; padding: 16px; }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px;
      margin-bottom: 14px;
    }
    .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    select, button, a.btn {
      min-height: 44px;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 600;
      font-family: inherit;
    }
    select {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
    }
    button, a.btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 0 16px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--text);
      cursor: pointer;
      text-decoration: none;
    }
    button.primary, a.btn.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
    .para {
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid transparent;
      margin-bottom: 10px;
      font-size: 17px;
      cursor: pointer;
    }
    .para.active {
      background: var(--accent-soft);
      border-color: var(--accent);
    }
    .muted { color: var(--muted); font-size: 13px; }
    .bottom-bar {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 30;
      display: flex;
      gap: 8px;
      padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
      background: var(--card);
      border-top: 1px solid var(--border);
    }
    .bottom-bar button { flex: 1; }
  </style>
</head>
<body>
  <header>
    <div class="brand">Qubee &amp; Fidel Reader</div>
    <div class="row">
      <button type="button" id="themeBtn" aria-label="Toggle theme">Theme</button>
      <a class="btn primary" href="${safeUrl}" target="_blank" rel="noopener noreferrer">Full Studio</a>
    </div>
  </header>

  <main>
    <div class="card">
      <div class="muted" style="margin-bottom:8px;">Offline Mobile Package · Choose Book or Passage</div>
      <div style="display:grid; gap:8px;">
        <select id="bookSelect" aria-label="Select book or passage"></select>
        <select id="chapterSelect" aria-label="Select chapter"></select>
      </div>
      <div class="row" style="margin-top:10px; justify-content:space-between;">
        <span class="muted" id="metaLine"></span>
        <select id="rateSelect" aria-label="Speech speed" style="width:auto; min-height:40px; padding:6px 10px;">
          <option value="0.85">0.85x Clear</option>
          <option value="1" selected>1.0x Normal</option>
          <option value="1.2">1.2x Brisk</option>
          <option value="1.4">1.4x Fast</option>
        </select>
      </div>
    </div>

    <div class="card" id="readerBody"></div>

    <div class="card">
      <div style="font-weight:700; font-size:15px;">Install on Phone Home Screen</div>
      <p class="muted" style="margin:6px 0 12px;">
        For Neural Gemini Afaan Oromoo voices and MP3/MP4 downloads, open the live studio URL in Android Chrome (Menu -&gt; Add to Home screen) or iPhone Safari (Share -&gt; Add to Home Screen).
      </p>
      <a class="btn" href="${safeUrl}" target="_blank" rel="noopener noreferrer">Open Live Studio (${safeUrl})</a>
    </div>
  </main>

  <div class="bottom-bar">
    <button type="button" id="prevBtn">Prev</button>
    <button type="button" id="playBtn" class="primary">Play Aloud</button>
    <button type="button" id="stopBtn">Stop</button>
    <button type="button" id="nextBtn">Next</button>
  </div>

  <script>
    ${swRegisterScript}
    const LIBRARY = ${dataJson};
    let bookIdx = 0;
    let chapterIdx = 0;
    let paraIdx = 0;
    let isPlaying = false;

    const bookSelect = document.getElementById('bookSelect');
    const chapterSelect = document.getElementById('chapterSelect');
    const readerBody = document.getElementById('readerBody');
    const metaLine = document.getElementById('metaLine');
    const rateSelect = document.getElementById('rateSelect');
    const playBtn = document.getElementById('playBtn');
    const stopBtn = document.getElementById('stopBtn');
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    const themeBtn = document.getElementById('themeBtn');

    themeBtn.addEventListener('click', () => {
      document.documentElement.classList.toggle('dark');
    });

    function normalizeOromoOs(text) {
      return text
        .replace(/([a-zA-Z])['’]([a-zA-Z])/g, '$1 $2')
        .replace(/dh/gi, 'd')
        .replace(/ph/gi, 'p')
        .replace(/q/gi, 'k')
        .replace(/x/gi, 't')
        .replace(/aa/gi, 'ah')
        .replace(/ee/gi, 'eh')
        .replace(/ii/gi, 'ee')
        .replace(/oo/gi, 'oh')
        .replace(/uu/gi, 'oo');
    }

    function stopSpeech() {
      isPlaying = false;
      playBtn.textContent = 'Play Aloud';
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    }

    function speakFrom(index) {
      const paras = LIBRARY[bookIdx].chapters[chapterIdx].paragraphs;
      if (!paras.length || index < 0 || index >= paras.length) {
        stopSpeech();
        return;
      }
      paraIdx = index;
      renderParagraphs();
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      isPlaying = true;
      playBtn.textContent = 'Reading...';
      const lang = LIBRARY[bookIdx].language || 'om';
      const raw = paras[index];
      const voices = window.speechSynthesis.getVoices();
      const native = voices.find((v) => v.lang.toLowerCase().startsWith(lang));
      const text = (!native && lang === 'om') ? normalizeOromoOs(raw) : raw;
      const u = new SpeechSynthesisUtterance(text);
      if (native) u.voice = native;
      u.lang = native ? native.lang : (lang === 'am' ? 'am-ET' : 'en-US');
      u.rate = Number(rateSelect.value) || 1;
      u.onend = () => {
        if (!isPlaying) return;
        if (index + 1 < paras.length) {
          speakFrom(index + 1);
        } else {
          stopSpeech();
        }
      };
      u.onerror = () => stopSpeech();
      window.speechSynthesis.speak(u);
    }

    function renderSelectors() {
      bookSelect.innerHTML = LIBRARY.map((b, i) => '<option value="' + i + '">' + b.title.replace(/</g, '&lt;') + '</option>').join('');
      bookSelect.value = String(bookIdx);
      const chs = LIBRARY[bookIdx].chapters;
      chapterSelect.innerHTML = chs.map((c, i) => '<option value="' + i + '">' + c.title.replace(/</g, '&lt;') + '</option>').join('');
      chapterSelect.value = String(chapterIdx);
    }

    function renderParagraphs() {
      const book = LIBRARY[bookIdx];
      const ch = book.chapters[chapterIdx];
      metaLine.textContent = book.subtitle + ' · Para ' + (paraIdx + 1) + '/' + ch.paragraphs.length;
      readerBody.innerHTML = '';
      ch.paragraphs.forEach((p, idx) => {
        const div = document.createElement('div');
        div.className = 'para' + (idx === paraIdx ? ' active' : '');
        div.textContent = p;
        div.addEventListener('click', () => speakFrom(idx));
        readerBody.appendChild(div);
      });
    }

    bookSelect.addEventListener('change', () => {
      stopSpeech();
      bookIdx = Number(bookSelect.value) || 0;
      chapterIdx = 0;
      paraIdx = 0;
      renderSelectors();
      renderParagraphs();
    });

    chapterSelect.addEventListener('change', () => {
      stopSpeech();
      chapterIdx = Number(chapterSelect.value) || 0;
      paraIdx = 0;
      renderParagraphs();
    });

    playBtn.addEventListener('click', () => {
      if (isPlaying) { stopSpeech(); } else { speakFrom(paraIdx); }
    });
    stopBtn.addEventListener('click', stopSpeech);
    prevBtn.addEventListener('click', () => {
      const next = Math.max(0, paraIdx - 1);
      if (isPlaying) speakFrom(next); else { paraIdx = next; renderParagraphs(); }
    });
    nextBtn.addEventListener('click', () => {
      const max = LIBRARY[bookIdx].chapters[chapterIdx].paragraphs.length - 1;
      const next = Math.min(max, paraIdx + 1);
      if (isPlaying) speakFrom(next); else { paraIdx = next; renderParagraphs(); }
    });

    renderSelectors();
    renderParagraphs();
  </script>
</body>
</html>`;
}

export async function buildMobilePwaZipBlob(
  books: GeneratedBook[],
  projects: DocumentProject[],
  liveStudioUrl: string
): Promise<Blob> {
  const zip = new JSZip();

  const html = buildStandaloneMobileAppHtml(books, projects, liveStudioUrl, {
    externalManifestHref: './manifest.webmanifest',
  });
  zip.file('index.html', html);

  const manifest = {
    id: './',
    name: 'Qubee & Fidel Studio',
    short_name: 'QubeeFidel',
    description:
      'Offline-capable Afaan Oromoo, Amharic, Ethiopian languages, and English book, audio, and video reader.',
    theme_color: '#0f766e',
    background_color: '#091b13',
    display: 'standalone',
    start_url: './index.html',
    scope: './',
    icons: [
      { src: './pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: './pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: './pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  zip.file('manifest.webmanifest', JSON.stringify(manifest, null, 2));

  zip.file(
    'sw.js',
    `const CACHE = 'qubee-mobile-bundle-v1';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './pwa-192x192.png', './pwa-512x512.png'])));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((cached) => cached || fetch(e.request)));
});
`
  );

  const assetNames = [
    'pwa-192x192.png',
    'pwa-512x512.png',
    'pwa-maskable-512x512.png',
    'apple-touch-icon.png',
    'icon.svg',
  ];

  await Promise.all(
    assetNames.map(async (name) => {
      try {
        const res = await fetch(`/${name}`);
        if (res.ok) {
          zip.file(name, await res.arrayBuffer());
        }
      } catch {
        // skip missing optional icon
      }
    })
  );

  zip.file(
    'INSTALL-ON-PHONE.txt',
    `QUBEE & FIDEL STUDIO — MOBILE PHONE INSTALL GUIDE

1) DIRECT INSTALL ON ANDROID CHROME / IPHONE SAFARI (RECOMMENDED):
   Open the live studio link on your mobile phone:
   ${liveStudioUrl}
   - Android Chrome / Edge: Tap "Install App" or browser Menu -> "Add to Home screen" / "Install app".
   - iPhone / iPad Safari: Tap Share -> "Add to Home Screen".

2) OFFLINE PORTABLE READER:
   Tap or open "index.html" directly on your mobile phone for instant offline Afaan Oromoo & book reading with voice playback.

3) SELF-HOSTED PWA (OPTIONAL ON ANDROID TERMUX OR LOCAL WEB SERVER):
   Extract this ZIP and serve the folder over localhost or HTTPS (for example: npx serve .), then open it in Chrome and tap "Install App".
`
  );

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
