const persianDigits = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
const persianMonths = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const punctuationOnly = /^[\s!-/:-@\[-`{-~،؛؟…«» -⁯]+$/u;

export function toPersianDigits(value: string): string {
  return value.replace(/[0-9]/g, d => persianDigits[Number(d)]);
}
export function toAsciiDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, ch => {
    const p = persianDigits.indexOf(ch); if (p>=0) return String(p);
    const a = ch.charCodeAt(0) - '٠'.charCodeAt(0); if (a>=0 && a<=9) return String(a);
    return ch;
  });
}
export function normalizeForSearch(input: string): string {
  let out = '';
  let lastWasSpace = true;
  for (const raw of input) {
    let ch = raw;
    if ('يىئۍې'.includes(ch)) ch = 'ی';
    else if ('كګڪ'.includes(ch)) ch = 'ک';
    else if (ch === 'ة') ch = 'ه';
    else if ('أإآٱٲٳ'.includes(ch)) ch = 'ا';
    else if (ch === 'ؤ') ch = 'و';
    else if ('ـ\u200C\u200D\u200E\u200F\uFEFF\u00A0'.includes(ch)) ch = ' ';
    else {
      const p = persianDigits.indexOf(ch); if (p>=0) ch = String(p);
      const code = ch.charCodeAt(0);
      if (code >= 0x0660 && code <= 0x0669) ch = String(code - 0x0660);
      else if (code >= 0x064B && code <= 0x065F) continue;
      else if (code === 0x0670) continue;
      else if (code >= 0x06D6 && code <= 0x06ED) continue;
    }
    const normalized = (ch >= 'A' && ch <= 'Z') ? ch.toLowerCase() : ch;
    if (normalized === ' ' || normalized === '\n' || normalized === '\t') {
      if (!lastWasSpace) { out += ' '; lastWasSpace = true; }
    } else { out += normalized; lastWasSpace = false; }
  }
  return out.trim();
}
export function searchTokens(query: string): string[] { return normalizeForSearch(query).split(' ').filter(Boolean); }
export function matchesSearch(title: string, transcript: string, query: string): boolean {
  const tokens = searchTokens(query); if (tokens.length === 0) return true;
  const haystack = normalizeForSearch(title) + ' ' + normalizeForSearch(transcript);
  const compact = haystack.replace(/ /g,'');
  return tokens.every(t => haystack.includes(t) || compact.includes(t.replace(/ /g,'')));
}
export function suggestTitle(transcript: string, fallback = 'یادداشت صوتی'): string {
  const cleaned = transcript.replace(/\n/g,' ').replace(/\s+/g,' ').trim();
  if (!cleaned) return fallback;
  const withoutEdge = cleaned.replace(/^[«»"'()[\]{}،,.:;؛\-–—\s]+/, '').trim();
  if (!withoutEdge || punctuationOnly.test(withoutEdge)) return fallback;
  const words = withoutEdge.split(' ').filter(Boolean);
  const selected: string[] = []; let length = 0;
  for (const w of words) { if (selected.length >= 8 || length + w.length > 46) break; selected.push(w); length += w.length+1; }
  const trimChars = /[،,؛;:\s.؟?!»«…"']+$/;
  let result = (selected.length ? selected.join(' ') : cleaned.slice(0,46)).replace(trimChars,'');
  const truncated = !selected.length || selected.length < words.length;
  if (truncated && result && !result.endsWith('…')) result += '…';
  return result || fallback;
}
export function snippet(transcript: string, maxChars = 130): string {
  const flat = transcript.replace(/\n/g,' ').replace(/\s+/g,' ').trim();
  if (!flat) return 'هنوز متنی برای این یادداشت ثبت نشده است.';
  return flat.length <= maxChars ? flat : flat.slice(0, maxChars).trimEnd() + '…';
}
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(Math.abs(ms)/1000));
  const h = Math.floor(total/3600), m = Math.floor((total%3600)/60), s = total%60;
  const raw = h>0 ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  return toPersianDigits(raw);
}
export function containsPersian(text: string): boolean { return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text); }
export function formatNumber(value: number): string { return toPersianDigits(String(value)); }

function persianParts(epochMs: number): {y:number;m:number;d:number} {
  try {
    const fmt = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {year:'numeric',month:'numeric',day:'numeric', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone});
    const parts = fmt.formatToParts(new Date(epochMs));
    const get = (t:string)=> Number(parts.find(p=>p.type===t)?.value || '0');
    return {y:get('year'), m:get('month'), d:get('day')};
  } catch { const d=new Date(epochMs); return {y:d.getFullYear(),m:d.getMonth()+1,d:d.getDate()}; }
}
export function formatPersianDate(epochMs: number): string {
  const {y,m,d} = persianParts(epochMs);
  return `${toPersianDigits(String(d))} ${persianMonths[Math.max(0,Math.min(11,m-1))]} ${toPersianDigits(String(y))}`;
}
export function formatFriendlyDate(epochMs: number, nowMs = Date.now()): string {
  const a = new Date(epochMs), b = new Date(nowMs);
  const sameDay = a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate();
  const yesterday = new Date(nowMs - 86400000);
  const isYesterday = a.getFullYear()===yesterday.getFullYear() && a.getMonth()===yesterday.getMonth() && a.getDate()===yesterday.getDate();
  const time = toPersianDigits(`${String(a.getHours()).padStart(2,'0')}:${String(a.getMinutes()).padStart(2,'0')}`);
  if (sameDay) return `امروز، ${time}`;
  if (isYesterday) return `دیروز، ${time}`;
  return formatPersianDate(epochMs);
}
export function formatFullDateTime(epochMs: number): string {
  const a = new Date(epochMs);
  const time = toPersianDigits(`${String(a.getHours()).padStart(2,'0')}:${String(a.getMinutes()).padStart(2,'0')}`);
  return `${formatPersianDate(epochMs)}، ساعت ${time}`;
}
