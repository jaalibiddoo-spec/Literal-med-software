import { useEffect, useMemo, useState } from 'react';
import {
  Braces,
  Check,
  Clock,
  Copy,
  Download,
  Globe,
  Hash,
  KeyRound,
  Link2,
  RefreshCw,
  Regex,
  ShieldCheck,
} from 'lucide-react';
import { HTTP_STATUS_REFS } from '../data/developerStudioData';

type ToolId =
  | 'json'
  | 'jwt'
  | 'encoding'
  | 'regex'
  | 'secrets'
  | 'hash'
  | 'timestamp'
  | 'http';

const TOOLS: Array<{ id: ToolId; label: string; icon: typeof Braces }> = [
  { id: 'json', label: 'JSON Formatter', icon: Braces },
  { id: 'jwt', label: 'JWT Decoder', icon: ShieldCheck },
  { id: 'encoding', label: 'Base64 & URL', icon: Link2 },
  { id: 'regex', label: 'Regex Tester', icon: Regex },
  { id: 'secrets', label: 'UUID & Secrets', icon: KeyRound },
  { id: 'hash', label: 'SHA Hasher', icon: Hash },
  { id: 'timestamp', label: 'Timestamps', icon: Clock },
  { id: 'http', label: 'HTTP & cURL', icon: Globe },
];

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };
  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      disabled={!text}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      {copied ? <Check className="h-3 w-3 text-teal-600" /> : <Copy className="h-3 w-3" />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
}

function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJsonKeys);
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[k] = sortJsonKeys((value as Record<string, unknown>)[k]);
    }
    return sorted;
  }
  return value;
}

function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToUtf8(input: string): string {
  const clean = input.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean.padEnd(clean.length + ((4 - (clean.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function safeUuidV4(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function escapeShellDouble(s: string): string {
  return s.replace(/(["\\$`])/g, '\\$1');
}

function escapeShellSingle(s: string): string {
  return s.replace(/'/g, "'\\''");
}

function toPythonLiteral(value: unknown, indent = 0): string {
  if (value === null) return 'None';
  if (value === true) return 'True';
  if (value === false) return 'False';
  if (typeof value === 'number' || typeof value === 'string') return JSON.stringify(value);
  const pad = ' '.repeat(indent + 4);
  const closePad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return `[\n${value.map((v) => `${pad}${toPythonLiteral(v, indent + 4)}`).join(',\n')},\n${closePad}]`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return `{\n${entries
      .map(([k, v]) => `${pad}${JSON.stringify(k)}: ${toPythonLiteral(v, indent + 4)}`)
      .join(',\n')},\n${closePad}}`;
  }
  return 'None';
}

function generateSecureSecret(length: number, includeSymbols: boolean): string {
  const base = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const symbols = '!@#$%^&*()-_=+[]{}';
  const alphabet = includeSymbols ? base + symbols : base;
  const random = new Uint32Array(length);
  crypto.getRandomValues(random);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[random[i] % alphabet.length];
  }
  return out;
}

export function DeveloperToolsPanel() {
  const [activeTool, setActiveTool] = useState<ToolId>('json');

  // JSON tool
  const [jsonInput, setJsonInput] = useState(
    '{\n  "studio": "Full-Stack Dev",\n  "languages": ["TypeScript", "Python", "SQL", "Go"],\n  "ready": true\n}'
  );
  const [jsonIndent, setJsonIndent] = useState<number>(2);
  const jsonResult = useMemo(() => {
    if (!jsonInput.trim()) return { valid: true, formatted: '', minified: '', sorted: '', keys: 0, error: '' };
    try {
      const parsed = JSON.parse(jsonInput);
      const countKeys = (v: unknown): number => {
        if (Array.isArray(v)) return v.reduce((s, x) => s + countKeys(x), 0);
        if (v && typeof v === 'object') {
          const obj = v as Record<string, unknown>;
          return Object.keys(obj).length + Object.values(obj).reduce<number>((s, x) => s + countKeys(x), 0);
        }
        return 0;
      };
      return {
        valid: true,
        formatted: JSON.stringify(parsed, null, jsonIndent),
        minified: JSON.stringify(parsed),
        sorted: JSON.stringify(sortJsonKeys(parsed), null, jsonIndent),
        keys: countKeys(parsed),
        error: '',
      };
    } catch (err) {
      return {
        valid: false,
        formatted: '',
        minified: '',
        sorted: '',
        keys: 0,
        error: err instanceof Error ? err.message : 'Invalid JSON',
      };
    }
  }, [jsonInput, jsonIndent]);

  // JWT tool
  const [jwtInput, setJwtInput] = useState(
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJkZXZfMDEiLCJuYW1lIjoiRnVsbC1TdGFjayBTdHVkaW8iLCJyb2xlIjoiZW5naW5lZXIiLCJpYXQiOjE3MzQ2NzIwMDB9.signature_placeholder'
  );
  const jwtResult = useMemo(() => {
    const trimmed = jwtInput.trim();
    if (!trimmed) return null;
    const parts = trimmed.split('.');
    if (parts.length < 2) return { error: 'JWT must have at least header.payload separated by dots.' };
    try {
      const header = JSON.parse(base64ToUtf8(parts[0])) as unknown;
      const payload = JSON.parse(base64ToUtf8(parts[1])) as unknown;
      if (
        !header ||
        typeof header !== 'object' ||
        Array.isArray(header) ||
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload)
      ) {
        return { error: 'JWT header and payload must be JSON objects.' };
      }
      const claims = payload as Record<string, unknown>;
      const exp = typeof claims.exp === 'number' && Number.isFinite(claims.exp) ? claims.exp : null;
      const iat = typeof claims.iat === 'number' && Number.isFinite(claims.iat) ? claims.iat : null;
      const nbf = typeof claims.nbf === 'number' && Number.isFinite(claims.nbf) ? claims.nbf : null;
      const isExpired = exp !== null ? Date.now() / 1000 > exp : null;
      return {
        header,
        payload: claims,
        signaturePresent: Boolean(parts[2]),
        expDate: exp !== null ? new Date(exp * 1000).toISOString() : null,
        iatDate: iat !== null ? new Date(iat * 1000).toISOString() : null,
        nbfDate: nbf !== null ? new Date(nbf * 1000).toISOString() : null,
        isExpired,
        error: '',
      };
    } catch {
      return { error: 'Could not decode Base64URL header or payload JSON.' };
    }
  }, [jwtInput]);

  // Encoding tool
  const [encInput, setEncInput] = useState('Hello Qubee & Fidel — Akkam jirta! ሰላም');
  const [encMode, setEncMode] = useState<'b64-enc' | 'b64-dec' | 'url-enc' | 'url-dec'>('b64-enc');
  const encOutput = useMemo(() => {
    try {
      if (encMode === 'b64-enc') return { value: utf8ToBase64(encInput), error: '' };
      if (encMode === 'b64-dec') return { value: base64ToUtf8(encInput), error: '' };
      if (encMode === 'url-enc') return { value: encodeURIComponent(encInput), error: '' };
      return { value: decodeURIComponent(encInput), error: '' };
    } catch (err) {
      return { value: '', error: err instanceof Error ? err.message : 'Invalid input for selected decode mode.' };
    }
  }, [encInput, encMode]);

  // Regex tool
  const [regexPattern, setRegexPattern] = useState('[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}');
  const [regexFlags, setRegexFlags] = useState('gi');
  const [regexSample, setRegexSample] = useState(
    'Reach our team at hello@example.org or support.dev@studio.io before 2026-12-31.'
  );
  const regexResult = useMemo(() => {
    if (!regexPattern) return { matches: [] as RegExpMatchArray[], error: '' };
    try {
      const safeFlags = Array.from(new Set(regexFlags.replace(/[^gimsuy]/g, '').split(''))).join('');
      const re = new RegExp(regexPattern, safeFlags.includes('g') ? safeFlags : `${safeFlags}g`);
      const matches = Array.from(regexSample.matchAll(re));
      return { matches, error: '' };
    } catch (err) {
      return { matches: [] as RegExpMatchArray[], error: err instanceof Error ? err.message : 'Invalid regex' };
    }
  }, [regexPattern, regexFlags, regexSample]);

  // UUID & secrets
  const [secretLen, setSecretLen] = useState(32);
  const [includeSymbols, setIncludeSymbols] = useState(true);
  const [uuids, setUuids] = useState<string[]>(() =>
    Array.from({ length: 4 }, () => safeUuidV4())
  );
  const [secretValue, setSecretValue] = useState<string>(() => generateSecureSecret(32, true));

  // Hash generator
  const [hashInput, setHashInput] = useState('qubee-fidel-dev-studio');
  const [hashAlgo, setHashAlgo] = useState<'SHA-256' | 'SHA-512' | 'SHA-1'>('SHA-256');
  const [hashUpper, setHashUpper] = useState(false);
  const [hashDigest, setHashDigest] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!globalThis.crypto?.subtle) {
        setHashDigest('Web Crypto API unavailable in this context.');
        return;
      }
      const data = new TextEncoder().encode(hashInput);
      const buf = await crypto.subtle.digest(hashAlgo, data);
      if (cancelled) return;
      const hex = Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      setHashDigest(hashUpper ? hex.toUpperCase() : hex);
    })();
    return () => {
      cancelled = true;
    };
  }, [hashInput, hashAlgo, hashUpper]);

  // Timestamps
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [tsInput, setTsInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const tsParsed = useMemo(() => {
    const raw = tsInput.trim();
    if (!raw) return null;
    let date: Date;
    if (/^-?\d+$/.test(raw)) {
      const n = Number(raw);
      date = new Date(Math.abs(n) < 1e11 ? n * 1000 : n);
    } else {
      date = new Date(raw);
    }
    if (Number.isNaN(date.getTime())) return { error: 'Enter a valid Unix timestamp or ISO date.' };
    return {
      iso: date.toISOString(),
      utc: date.toUTCString(),
      local: date.toLocaleString(),
      epochSec: Math.floor(date.getTime() / 1000),
      epochMs: date.getTime(),
      error: '',
    };
  }, [tsInput]);

  // HTTP snippet builder
  const [httpMethod, setHttpMethod] = useState<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>('POST');
  const [httpUrl, setHttpUrl] = useState('https://api.example.com/v1/projects');
  const [httpToken, setHttpToken] = useState('');
  const [httpBody, setHttpBody] = useState('{\n  "title": "New API Service"\n}');
  const [statusFilter, setStatusFilter] = useState('');

  const httpSnippets = useMemo(() => {
    const hasBody = httpMethod !== 'GET' && httpMethod !== 'DELETE' && Boolean(httpBody.trim());
    const compactBody = hasBody ? httpBody.replace(/\s+/g, ' ').trim() : '';
    let parsedBody: unknown = undefined;
    let bodyIsValidJson = false;
    if (hasBody) {
      try {
        parsedBody = JSON.parse(httpBody);
        bodyIsValidJson = true;
      } catch {
        bodyIsValidJson = false;
      }
    }
    const curlLines = [`curl -X ${httpMethod} "${escapeShellDouble(httpUrl)}"`];
    if (httpToken.trim()) {
      curlLines.push(`  -H "Authorization: Bearer ${escapeShellDouble(httpToken.trim())}"`);
    }
    if (hasBody) {
      curlLines.push(`  -H "Content-Type: application/json"`);
      const curlPayload = bodyIsValidJson ? JSON.stringify(parsedBody) : compactBody;
      curlLines.push(`  -d '${escapeShellSingle(curlPayload)}'`);
    }
    const headersObj: Record<string, string> = {};
    if (httpToken.trim()) headersObj.Authorization = `Bearer ${httpToken.trim()}`;
    if (hasBody) headersObj['Content-Type'] = 'application/json';
    const fetchBodyLine = hasBody
      ? bodyIsValidJson
        ? `\n  body: JSON.stringify(${JSON.stringify(parsedBody)}),`
        : `\n  body: ${JSON.stringify(httpBody)},`
      : '';
    const fetchCode = `const res = await fetch(${JSON.stringify(httpUrl)}, {\n  method: ${JSON.stringify(
      httpMethod
    )},${
      Object.keys(headersObj).length
        ? `\n  headers: ${JSON.stringify(headersObj, null, 2).replace(/\n/g, '\n  ')},`
        : ''
    }${fetchBodyLine}\n});\nconst data = await res.json();`;
    const pyBodyLine = hasBody
      ? bodyIsValidJson
        ? `\n    json=${toPythonLiteral(parsedBody, 4)},`
        : `\n    data=${JSON.stringify(httpBody)},`
      : '';
    const pyCode = `import requests\n\nres = requests.${httpMethod.toLowerCase()}(\n    ${JSON.stringify(
      httpUrl
    )},${
      Object.keys(headersObj).length ? `\n    headers=${toPythonLiteral(headersObj, 4)},` : ''
    }${pyBodyLine}\n    timeout=15,\n)\nprint(res.status_code, res.json())`;
    return { curl: curlLines.join(' \\\n'), fetchCode, pyCode };
  }, [httpMethod, httpUrl, httpToken, httpBody]);

  const filteredStatuses = useMemo(() => {
    const q = statusFilter.trim().toLowerCase();
    if (!q) return HTTP_STATUS_REFS;
    return HTTP_STATUS_REFS.filter(
      (s) =>
        String(s.code).includes(q) ||
        s.label.toLowerCase().includes(q) ||
        s.meaning.toLowerCase().includes(q)
    );
  }, [statusFilter]);

  const downloadJson = (content: string, name: string) => {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveTool(tool.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                active
                  ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-amber-500/50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>

      {activeTool === 'json' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                JSON Formatter, Validator &amp; Key Sorter
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                100% local processing — payloads never leave your browser.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="JSON indentation"
                value={jsonIndent}
                onChange={(e) => setJsonIndent(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value={2}>2 spaces</option>
                <option value={4}>4 spaces</option>
              </select>
              <button
                type="button"
                disabled={!jsonResult.valid}
                onClick={() => setJsonInput(jsonResult.formatted)}
                className="rounded-lg bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
              >
                Format
              </button>
              <button
                type="button"
                disabled={!jsonResult.valid}
                onClick={() => setJsonInput(jsonResult.sorted)}
                className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Sort Keys
              </button>
              <button
                type="button"
                disabled={!jsonResult.valid}
                onClick={() => setJsonInput(jsonResult.minified)}
                className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Minify
              </button>
              <CopyButton text={jsonResult.valid ? jsonResult.formatted : jsonInput} />
              <button
                type="button"
                disabled={!jsonResult.valid || !jsonResult.formatted}
                onClick={() => downloadJson(jsonResult.formatted, 'formatted.json')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-3 w-3" />
                .json
              </button>
            </div>
          </div>

          <textarea
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            rows={11}
            spellCheck={false}
            placeholder="Paste raw JSON here..."
            className="w-full rounded-xl border border-slate-300 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-emerald-300 focus:border-amber-400 focus:outline-none dark:border-slate-700"
          />

          {!jsonInput.trim() ? (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Paste JSON above to validate, format, minify, or sort keys.
            </div>
          ) : jsonResult.valid ? (
            <div className="flex flex-wrap items-center gap-4 text-xs text-teal-700 dark:text-teal-400">
              <span>Valid JSON</span>
              <span className="font-mono">{jsonResult.keys} keys</span>
              <span className="font-mono">{new Blob([jsonInput]).size} bytes</span>
            </div>
          ) : (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-mono text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {jsonResult.error}
            </div>
          )}
        </div>
      )}

      {activeTool === 'jwt' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              JWT Decoder &amp; Claims Inspector
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Decodes Base64URL header and payload locally. Never paste live production secrets into untrusted sites.
            </p>
          </div>
          <textarea
            value={jwtInput}
            onChange={(e) => setJwtInput(e.target.value)}
            rows={3}
            spellCheck={false}
            placeholder="Paste a JWT token (header.payload.signature)..."
            className="w-full rounded-xl border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-amber-200 focus:border-amber-400 focus:outline-none dark:border-slate-700"
          />
          {jwtResult && 'error' in jwtResult && jwtResult.error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {jwtResult.error}
            </div>
          ) : jwtResult && 'header' in jwtResult ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Header</span>
                  <CopyButton text={JSON.stringify(jwtResult.header, null, 2)} />
                </div>
                <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-xs text-sky-300">
                  {JSON.stringify(jwtResult.header, null, 2)}
                </pre>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Payload</span>
                  <CopyButton text={JSON.stringify(jwtResult.payload, null, 2)} />
                </div>
                <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-xs text-emerald-300">
                  {JSON.stringify(jwtResult.payload, null, 2)}
                </pre>
              </div>
              <div className="md:col-span-2 flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                <span>
                  Signature: <strong>{jwtResult.signaturePresent ? 'Present (not verified)' : 'Missing'}</strong>
                </span>
                {jwtResult.iatDate && (
                  <span>
                    Issued: <strong className="font-mono">{jwtResult.iatDate}</strong>
                  </span>
                )}
                {jwtResult.nbfDate && (
                  <span>
                    Not Before: <strong className="font-mono">{jwtResult.nbfDate}</strong>
                  </span>
                )}
                {jwtResult.expDate && (
                  <span className={jwtResult.isExpired ? 'text-red-600 dark:text-red-400' : 'text-teal-700 dark:text-teal-400'}>
                    Expires: <strong className="font-mono">{jwtResult.expDate}</strong>{' '}
                    ({jwtResult.isExpired ? 'Expired' : 'Active'})
                  </span>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {activeTool === 'encoding' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                UTF-8 Safe Base64 &amp; URL Encoder / Decoder
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Handles Afaan Oromoo diacritics, Ethiopic Fidel, and multi-byte Unicode cleanly.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['b64-enc', 'Base64 Encode'],
                  ['b64-dec', 'Base64 Decode'],
                  ['url-enc', 'URL Encode'],
                  ['url-dec', 'URL Decode'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setEncMode(id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    encMode === id
                      ? 'bg-teal-700 text-white'
                      : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Input</label>
              <textarea
                value={encInput}
                onChange={(e) => setEncInput(e.target.value)}
                rows={6}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Output</label>
                <CopyButton text={encOutput.value} />
              </div>
              {encOutput.error ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                  {encOutput.error}
                </div>
              ) : (
                <textarea
                  readOnly
                  value={encOutput.value}
                  rows={6}
                  className="w-full rounded-xl border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-amber-200 dark:border-slate-700"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {activeTool === 'regex' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Live Regular Expression Tester
            </h3>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {[
                ['Email', '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}'],
                ['URL', 'https?://[^\\s]+'],
                ['UUID', '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'],
                ['ISO Date', '\\d{4}-\\d{2}-\\d{2}'],
              ].map(([name, pat]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setRegexPattern(pat)}
                  className="rounded-md border border-slate-300 px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
            <input
              value={regexPattern}
              onChange={(e) => setRegexPattern(e.target.value)}
              placeholder="Regex pattern..."
              className="rounded-lg border border-slate-300 bg-slate-950 px-3 py-2 font-mono text-xs text-amber-200 focus:border-amber-400 focus:outline-none dark:border-slate-700"
            />
            <input
              value={regexFlags}
              onChange={(e) => setRegexFlags(e.target.value)}
              placeholder="Flags (gi)"
              aria-label="Regex flags"
              className="rounded-lg border border-slate-300 bg-slate-950 px-3 py-2 font-mono text-xs text-sky-300 focus:border-amber-400 focus:outline-none dark:border-slate-700"
            />
          </div>
          <textarea
            value={regexSample}
            onChange={(e) => setRegexSample(e.target.value)}
            rows={4}
            placeholder="Sample text to match..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          {regexResult.error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-mono text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {regexResult.error}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                {regexResult.matches.length} match{regexResult.matches.length === 1 ? '' : 'es'} found
                {regexResult.matches.length > 30 && (
                  <span className="ml-2 font-normal text-slate-500">
                    (showing first 30)
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {regexResult.matches.slice(0, 30).map((m, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-mono text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    {m[0] === '' ? <span className="italic opacity-70">(empty)</span> : m[0]}
                    <span className="ml-1.5 text-[10px] text-amber-700 dark:text-amber-400">@{m.index}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTool === 'secrets' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">UUID v4 Generator</h3>
              <div className="flex items-center gap-1.5">
                <CopyButton text={uuids.join('\n')} label="Copy All" />
                <button
                  type="button"
                  onClick={() => setUuids(Array.from({ length: 4 }, () => safeUuidV4()))}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <RefreshCw className="h-3 w-3" />
                  New
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              {uuids.map((id) => (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300"
                >
                  <span className="truncate">{id}</span>
                  <CopyButton text={id} />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Cryptographic Secret / Password
              </h3>
              <button
                type="button"
                onClick={() => setSecretValue(generateSecureSecret(secretLen, includeSymbols))}
                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-600"
              >
                <RefreshCw className="h-3 w-3" />
                Generate
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2">
                <span>Length: {secretLen}</span>
                <input
                  type="range"
                  min={16}
                  max={64}
                  value={secretLen}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setSecretLen(next);
                    setSecretValue(generateSecureSecret(next, includeSymbols));
                  }}
                  className="accent-teal-600"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSymbols}
                  onChange={(e) => {
                    setIncludeSymbols(e.target.checked);
                    setSecretValue(generateSecureSecret(secretLen, e.target.checked));
                  }}
                  className="accent-amber-500"
                />
                <span>Symbols</span>
              </label>
            </div>
            <div className="break-all rounded-xl bg-slate-950 p-3 font-mono text-xs text-amber-200">
              {secretValue}
            </div>
            <CopyButton text={secretValue} label="Copy Secret" />
          </div>
        </div>
      )}

      {activeTool === 'hash' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Web Crypto Hash Generator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                For checksums and integrity checks only — always use Argon2id or bcrypt for passwords.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Hash algorithm"
                value={hashAlgo}
                onChange={(e) => setHashAlgo(e.target.value as 'SHA-256' | 'SHA-512' | 'SHA-1')}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="SHA-256">SHA-256</option>
                <option value="SHA-512">SHA-512</option>
                <option value="SHA-1">SHA-1 (legacy)</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hashUpper}
                  onChange={(e) => setHashUpper(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Uppercase</span>
              </label>
            </div>
          </div>
          <textarea
            value={hashInput}
            onChange={(e) => setHashInput(e.target.value)}
            rows={4}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {hashAlgo} Digest
              </span>
              <CopyButton text={hashDigest} />
            </div>
            <div className="break-all rounded-xl bg-slate-950 p-3 font-mono text-xs text-sky-300">
              {hashDigest}
            </div>
          </div>
        </div>
      )}

      {activeTool === 'timestamp' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Unix Timestamp &amp; ISO Date Converter
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live epoch: <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">{Math.floor(nowMs / 1000)}</span> s · <span className="font-mono">{nowMs}</span> ms
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTsInput(String(Math.floor(Date.now() / 1000)))}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              Use Current Time
            </button>
          </div>
          <input
            value={tsInput}
            onChange={(e) => setTsInput(e.target.value)}
            placeholder="Unix seconds, milliseconds, or ISO 8601 date..."
            className="w-full rounded-xl border border-slate-300 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-amber-200 focus:border-amber-400 focus:outline-none dark:border-slate-700"
          />
          {tsParsed && 'error' in tsParsed && tsParsed.error ? (
            <div className="text-xs text-red-600 dark:text-red-400">{tsParsed.error}</div>
          ) : tsParsed && 'iso' in tsParsed ? (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              {([
                ['ISO 8601', tsParsed.iso],
                ['UTC String', tsParsed.utc],
                ['Local Time', tsParsed.local],
                ['Epoch Seconds', String(tsParsed.epochSec)],
                ['Epoch Milliseconds', String(tsParsed.epochMs)],
              ] as Array<[string, string]>).map(([label, val]) => (
                <div
                  key={label}
                  className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
                    <CopyButton text={val} />
                  </div>
                  <span className="font-mono text-slate-900 dark:text-white break-all">{val}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {activeTool === 'http' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              cURL, Fetch &amp; Python Requests Snippet Builder
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-[120px_1fr]">
              <select
                aria-label="HTTP method"
                value={httpMethod}
                onChange={(e) => setHttpMethod(e.target.value as typeof httpMethod)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
              >
                {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <input
                value={httpUrl}
                onChange={(e) => setHttpUrl(e.target.value)}
                placeholder="https://api.example.com/..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <input
                value={httpToken}
                onChange={(e) => setHttpToken(e.target.value)}
                placeholder="Optional Bearer token placeholder..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              {httpMethod !== 'GET' && httpMethod !== 'DELETE' && (
                <textarea
                  value={httpBody}
                  onChange={(e) => setHttpBody(e.target.value)}
                  rows={2}
                  placeholder="JSON request body..."
                  className="rounded-lg border border-slate-300 bg-slate-950 p-2 font-mono text-xs text-emerald-300 dark:border-slate-700"
                />
              )}
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              {(
                [
                  ['cURL', httpSnippets.curl],
                  ['JS fetch()', httpSnippets.fetchCode],
                  ['Python requests', httpSnippets.pyCode],
                ] as const
              ).map(([title, code]) => (
                <div key={title} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{title}</span>
                    <CopyButton text={code} />
                  </div>
                  <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                    {code}
                  </pre>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                HTTP Status Code Reference
              </h3>
              <input
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                placeholder="Filter (e.g. 401, timeout)..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {filteredStatuses.map((st) => (
                <div
                  key={st.code}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-sm font-bold ${
                        st.code >= 500
                          ? 'text-red-600 dark:text-red-400'
                          : st.code >= 400
                            ? 'text-amber-700 dark:text-amber-400'
                            : st.code >= 300
                              ? 'text-sky-700 dark:text-sky-400'
                              : 'text-teal-700 dark:text-teal-400'
                      }`}
                    >
                      {st.code}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500">{st.group.split(' ')[0]}</span>
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">{st.label}</div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                    {st.meaning}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
