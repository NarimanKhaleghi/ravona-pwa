import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getSettings, subscribeSettings, setSettings, S, resetSettings } from './data/settings';
import { ensureLoaded, subscribe as subscribeRepo, getNotes, getFolders, purgeExpiredTrash, recoverInterruptedRecordings } from './data/repo';

import type { AppSettings } from './domain/models';
import { type RecordingUiState, IDLE_RECORDING } from './domain/models';
import { initI18n, t, getActiveLocale, setActiveLocale, isRtl, subscribeI18n, resolveLocale } from './i18n';
import { matchesSearch } from './utils/persian';
import { RecordingController } from './features/record/RecordingController';
import { Onboarding, RecordTab, FilesScreen, SettingsScreen, NoteScreen, LicensesScreen, LockScreen } from './screens';

type Tab = 'record'|'files'|'settings';
type Route = {name:'main'}|{name:'note';id:number}|{name:'licenses'};

function useSettings(){ return useSyncExternalStore(subscribeSettings, getSettings, getSettings); }
function useRepo(){
  const n = useSyncExternalStore(subscribeRepo, getNotes, getNotes);
  const f = useSyncExternalStore(subscribeRepo, getFolders, getFolders);
  return {notes:n, folders:f};
}
function useI18n(){ return useSyncExternalStore(subscribeI18n, getActiveLocale, getActiveLocale); }

function applyTheme(settings: AppSettings){
  const mode = settings.themeMode;
  let dark = false;
  if (mode==='dark' || mode==='amoled') dark = true;
  if (mode==='system') dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = mode==='amoled' ? 'amoled' : (dark ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty('--text-scale', String(settings.textScale || 1));
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', theme==='light' ? '#1F5C55' : (theme==='amoled'?'#000000':'#101816'));
}
function applyLocale(locale:string){
  const rtl = isRtl(locale);
  document.documentElement.lang = locale;
  document.documentElement.dir = rtl ? 'rtl' : 'ltr';
}

const NOTE_FILTERS = {
  ALL:'all', FAV:'fav', TRASH:'trash', FOLDER_PREFIX:'folder:'
};

export default function App(){
  const settings = useSettings();
  const locale = useI18n();
  const {notes, folders} = useRepo(); void setSettings; void resetSettings; void S;
  const [ready,setReady]=useState(false);
  const [route,setRoute]=useState<Route>({name:'main'});
  const [tab,setTab]=useState<Tab>('record');
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState(NOTE_FILTERS.ALL);
  const [recording,setRecording]=useState<RecordingUiState>(IDLE_RECORDING);
  const [importState,setImportState]=useState<{active:boolean;progress:number|null;stage:string;error:string|null;completedNoteId:number|null}>({active:false,progress:null,stage:'',error:null,completedNoteId:null});


  useEffect(()=>{ (async()=>{
    await initI18n();
    await ensureLoaded();
    await recoverInterruptedRecordings();
    await purgeExpiredTrash(getSettings().trashRetentionDays);
    setReady(true);
  })(); },[]);

  useEffect(()=>{ applyTheme(settings); },[settings.themeMode, settings.textScale, settings.largeText]);
  useEffect(()=>{ const l = resolveLocale(settings.uiLanguage); setActiveLocale(l).then(()=>applyLocale(getActiveLocale())); },[settings.uiLanguage]);
  useEffect(()=>{ applyLocale(locale); },[locale]);
  useEffect(()=>{
    if (settings.uiLanguage!=='system') return;
    const mm = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = ()=>applyTheme(getSettings());
    mm.addEventListener?.('change', fn); return ()=>mm.removeEventListener?.('change', fn);
  },[settings.uiLanguage, settings.themeMode]);

  // lock
  const [unlocked,setUnlocked]=useState(!getSettings().appLockEnabled);
  const [bgAt,setBgAt]=useState(0);
  useEffect(()=>{ if(!settings.appLockEnabled) setUnlocked(true); },[settings.appLockEnabled]);
  useEffect(()=>{
    const onVis = ()=>{
      const s = getSettings();
      if (document.visibilityState==='hidden') {
        if (s.appLockEnabled) {
          if (s.appLockTimeoutSeconds<=0) { setUnlocked(false); setBgAt(0); }
          else if (unlocked) setBgAt(Date.now());
        }
      } else {
        if (s.appLockEnabled && unlocked && bgAt>0) {
          if (Date.now()-bgAt >= s.appLockTimeoutSeconds*1000) setUnlocked(false);
        }
        if (bgAt>0) setBgAt(0);
      }
    };
    document.addEventListener('visibilitychange', onVis); return ()=>document.removeEventListener('visibilitychange', onVis);
  },[unlocked,bgAt,settings.appLockEnabled,settings.appLockTimeoutSeconds]);

  const visibleNotes = useMemo(()=>{
    const q = query.trim();
    return notes.filter(n=>{
      if (n.status !== 'saved') return false;
      if (filter === NOTE_FILTERS.TRASH) { if (!n.deletedAt) return false; }
      else { if (n.deletedAt) return false; }
      if (filter === NOTE_FILTERS.FAV && !n.favorite) return false;
      if (filter.startsWith(NOTE_FILTERS.FOLDER_PREFIX)) {
        const id = Number(filter.slice(NOTE_FILTERS.FOLDER_PREFIX.length));
        if (n.folderId !== id) return false;
      }
      if (q && !matchesSearch(n.title, n.transcript, q)) return false;
      return true;
    });
  },[notes,query,filter]);

  // recording controller (web)
  const recRef = useRef<RecordingController|null>(null);
  if (!recRef.current) recRef.current = new RecordingController(setRecording);
  const rec = recRef.current!;

  useEffect(()=>{ if (recording.completedNoteId){ const id=recording.completedNoteId; rec.consumeCompleted(); setTab('files'); setRoute({name:'note',id}); } },[recording.completedNoteId]);

  if (!ready) return <div className="center-page"><div className="brand-mark"><img src={`${import.meta.env.BASE_URL}assets/logo.png`} alt="Ravona"/></div><div className="spacer"/><div className="muted">{t('در حال آماده‌سازی')}</div></div>;

  if (!settings.onboardingDone) {
    return <Onboarding settings={settings} onDone={()=>{ S.setOnboardingDone(true); }} />;
  }

  const openNote = (id:number)=> setRoute({name:'note',id});
  const back = ()=> setRoute({name:'main'});

  return (
    <div className="app-shell">
      {route.name==='main' && (
        <>
          <div className="main-content">
            {tab==='record' && <RecordTab settings={settings} recording={recording} rec={rec} importState={importState} setImportState={setImportState} openNote={openNote} />}
            {tab==='files' && <FilesScreen notes={visibleNotes} allNotes={notes} folders={folders} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} openNote={openNote} importState={importState} />}
            {tab==='settings' && <SettingsScreen settings={settings} notes={notes} folders={folders} onOpenLicenses={()=>setRoute({name:'licenses'})} />}
          </div>
          <nav className="tabbar">
            <button className={`tabbtn ${tab==='record'?'active':''}`} onClick={()=>setTab('record')}><div className="ico">🎙️</div><span>{t('ضبط')}</span></button>
            <button className={`tabbtn ${tab==='files'?'active':''}`} onClick={()=>setTab('files')}><div className="ico">📄</div><span>{t('فایل‌ها')}</span></button>
            <button className={`tabbtn ${tab==='settings'?'active':''}`} onClick={()=>setTab('settings')}><div className="ico">⚙️</div><span>{t('تنظیمات')}</span></button>
          </nav>
        </>
      )}
      {route.name==='note' && <NoteScreen noteId={route.id} onBack={back} folders={folders} />}
      {route.name==='licenses' && <LicensesScreen onBack={back} />}
      {settings.appLockEnabled && !unlocked && <LockScreen settings={settings} onUnlocked={()=>setUnlocked(true)} />}
    </div>
  );
}
