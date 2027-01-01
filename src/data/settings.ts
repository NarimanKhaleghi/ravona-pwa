import { DEFAULT_SETTINGS, type AppSettings, type ThemeMode } from '../domain/models';

const KEY = 'ravona_settings_v1';
type Listener = () => void;
const listeners = new Set<Listener>();
let _settings: AppSettings = read();

function read(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...p, themeMode: coerceTheme(p.themeMode) };
  } catch { return { ...DEFAULT_SETTINGS }; }
}
function coerceTheme(v:any): ThemeMode { return (['system','light','dark','amoled'].includes(v)?v:'system'); }
function save(){ localStorage.setItem(KEY, JSON.stringify(_settings)); listeners.forEach(l=>l()); }
export function subscribeSettings(l:Listener){ listeners.add(l); return ()=>listeners.delete(l); }
export function getSettings(){ return _settings; }
export function setSettings(patch: Partial<AppSettings>){ _settings = { ..._settings, ...patch }; save(); }
export function replaceSettings(next: AppSettings){ _settings = { ...DEFAULT_SETTINGS, ...next }; save(); }
export function resetSettings(){ _settings = { ...DEFAULT_SETTINGS }; save(); }

// convenience setters mirroring Android
export const S = {
  setOnboardingDone:(v:boolean)=>setSettings({onboardingDone:v}),
  setThemeMode:(v:ThemeMode)=>setSettings({themeMode:v}),
  setLowCpu:(v:boolean)=>setSettings({lowCpu:v}),
  setSaveAudio:(v:boolean)=>setSettings({saveAudio:v}),
  setLargeText:(v:boolean)=>setSettings({largeText:v, textScale: v?1.15:1.0}),
  setTextScale:(scale:number)=>{ const s=Math.min(1.35,Math.max(0.85,scale)); setSettings({textScale:s, largeText:s>1.05}); },
  setAppLanguage:(language:string)=>setSettings({appLanguage:language, languageSelected:true}),
  setUiLanguage:(language:string)=>setSettings({uiLanguage:language}),
  setCompressAudio:(v:boolean)=>setSettings({compressAudio:v}),
  setInputDevice:(id:string)=>setSettings({inputDeviceId:id}),
  setAppLockEnabled:(v:boolean)=>setSettings({appLockEnabled:v}),
  setAppLockType:(t:string)=>setSettings({appLockType:(t==='pattern'||t==='password')?t:'pin'}),
  setAppLockBiometric:(v:boolean)=>setSettings({appLockBiometric:v}),
  setAppLockTimeout:(sec:number)=>setSettings({appLockTimeoutSeconds:Math.max(0,Math.min(3600,sec))}),
  setAutoLanguageId:(v:boolean)=>setSettings({autoLanguageId:v}),
  setContextBias:(title:string,description:string,caption:string,score:number)=>setSettings({contextTitle:title,contextDescription:description,contextCaption:caption,contextScore:Math.max(0,Math.min(5,score))}),
  setTrashRetentionDays:(d:number)=>setSettings({trashRetentionDays:Math.max(0,Math.min(365,Math.floor(d)))}),
};
