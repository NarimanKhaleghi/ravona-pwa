import { getSettings } from '../data/settings';

export type UiLanguageOption = { key:string; locale:string; nativeName:string; nameEn:string; nameFa:string };
let options: UiLanguageOption[] = [];
const tables = new Map<string, Record<string,string>>();
let activeLocale = 'fa';
const listeners = new Set<()=>void>();
function emit(){ listeners.forEach(l=>l()); }
export function subscribeI18n(l:()=>void){ listeners.add(l); return ()=>listeners.delete(l); }

export async function initI18n(){
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}assets/i18n/languages.json`);
    const root = await r.json();
    const arr = root.languages || [];
    options = arr.map((o:any)=>({key:o.key, locale:o.locale||o.key, nativeName:o.native||o.key, nameEn:o.en||o.key, nameFa:o.fa||o.key}));
  } catch {
    options = [{key:'fa',locale:'fa',nativeName:'فارسی',nameEn:'Persian',nameFa:'فارسی'},{key:'en',locale:'en',nativeName:'English',nameEn:'English',nameFa:'انگلیسی'}];
  }
  activeLocale = resolveLocale(getSettings().uiLanguage);
  await ensureTable(activeLocale);
  if (activeLocale !== 'en') await ensureTable('en');
  emit();
}

async function ensureTable(locale:string){
  if (!locale || locale==='fa' || tables.has(locale)) return;
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}assets/i18n/${locale}.json`);
    if (!r.ok) { tables.set(locale, {}); return; }
    tables.set(locale, await r.json());
  } catch { tables.set(locale, {}); }
}

export function getOptions(){ return options; }
export function getActiveLocale(){ return activeLocale; }
export async function setActiveLocale(locale:string){ activeLocale = locale; await ensureTable(locale); if(locale!=='en') await ensureTable('en'); emit(); }

export function resolveLocale(setting: string): string {
  if (setting !== 'system') {
    if (setting==='fa' || setting==='en') return setting;
    const found = options.find(o=>o.key===setting); return found ? found.locale : setting;
  }
  return resolveSystemLocale(navigator.language || 'en');
}
export function resolveSystemLocale(sys: string): string {
  const wantTag = sys.replace('_','-').toLowerCase();
  const wantLang = wantTag.split('-')[0];
  if (!wantLang) return 'en';
  const byTag = options.find(o=>o.locale.toLowerCase()===wantTag || o.key.toLowerCase()===wantTag);
  if (byTag) return byTag.locale;
  const byLang = options.find(o=>o.locale.split('-')[0].toLowerCase()===wantLang);
  return byLang ? byLang.locale : 'en';
}

export function isRtl(locale = activeLocale): boolean {
  const parts = locale.replace('_','-').split('-');
  const lang = (parts[0]||'').toLowerCase();
  const rtl = new Set(['fa','ar','he','ur','ckb','ku','ps','sd','yi','dv','ks','ug','arc','azb','glk','mzn','lrc','bqi','bgn','pnb','bal','khw']);
  if (rtl.has(lang)) {
    if (lang==='ku') return /ckb|sorani|arab/i.test(locale);
    return true;
  }
  return parts.some(p=>['Arab','Hebr','Syrc','Thaa'].includes(p));
}

export function t(fa: string, ...args: any[]): string {
  const locale = activeLocale;
  let out = fa;
  if (fa && !(locale==='fa' || locale.startsWith('fa-'))) {
    if (locale==='en' || locale.startsWith('en-')) {
      out = tables.get('en')?.[fa] || fa;
    } else {
      out = tables.get(locale)?.[fa] || tables.get('en')?.[fa] || fa;
    }
  }
  args.forEach((a,i)=>{ out = out.replaceAll(`{${i}}`, String(a)); });
  return out;
}
export function tr(fa: string, en: string, ...args:any[]): string {
  // use en as authored fallback
  const locale = activeLocale;
  let out = fa;
  if (!(locale==='fa' || locale.startsWith('fa-'))) {
    if (locale==='en' || locale.startsWith('en-')) out = en || tables.get('en')?.[fa] || fa;
    else out = tables.get(locale)?.[fa] || en || tables.get('en')?.[fa] || fa;
  }
  args.forEach((a,i)=>{ out = out.replaceAll(`{${i}}`, String(a)); });
  return out;
}
