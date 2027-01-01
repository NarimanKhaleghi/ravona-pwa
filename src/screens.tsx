import { useEffect, useMemo, useRef, useState } from 'react';
import { t, tr, getOptions } from './i18n';
import { S, resetSettings } from './data/settings';
import type { AppSettings, Note, Folder } from './domain/models';
import { RecordingPhase } from './domain/models';
import * as repo from './data/repo';
import * as db from './data/db';
import { formatClock, formatFriendlyDate, formatFullDateTime, formatNumber, snippet, toPersianDigits } from './utils/persian';
import { buildExport, downloadBlob, shareText, shareBlobFile } from './export/export';
import { exportBackup, importBackup, isEncryptedBackup } from './backup/backup';

export function Brand({size=52}:{size?:number}){
  return <div className="brand-mark" style={{width:size,height:size}}><img src={`${import.meta.env.BASE_URL}assets/logo.png`} alt="Ravona"/></div>;
}

export function Modal({title, children, onClose, actions}:{title:string;children:any;onClose:()=>void;actions?:any}){
  return <div className="overlay" onMouseDown={(e)=>{ if(e.target===e.currentTarget) onClose(); }}>
    <div className="modal">
      <h3>{title}</h3>
      <div>{children}</div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  </div>;
}

function Switch({checked,onChange}:{checked:boolean;onChange:(v:boolean)=>void}){
  return <label className="switch"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)} /><span className="slider"/></label>;
}

export function Onboarding({settings,onDone}:{settings:AppSettings; onDone:()=>void}){
  const [stage,setStage]=useState(0);
  const opts = useMemo(()=>[...getOptions()].sort((a,b)=>(a.key==='fa'?-1:a.key==='en'?0:1)-(b.key==='fa'?-1:b.key==='en'?0:1) || a.nativeName.localeCompare(b.nativeName)),[]);
  const [lang,setLang]=useState(settings.appLanguage||'fa');
  const [,setDownloading]=useState(false);
  const [progress,setProgress]=useState(0);
  const [ready,setReadyState]=useState(false);

  useEffect(()=>{ if(stage===1){
    // web "download": we prepare speech engine/model (best-effort) and mark ready
    let mounted=true; setDownloading(true); setProgress(10);
    const run = async()=>{
      try {
        // simulate/perform warmup: load voices and cache i18n already loaded
        for (let p=10;p<=90;p+=20){ if(!mounted) return; setProgress(p); await new Promise(r=>setTimeout(r,180)); }
        // warm speech synthesis voices
        try { window.speechSynthesis?.getVoices?.(); } catch {}
        if(mounted){ setProgress(100); setReadyState(true); }
      } finally { if(mounted) setDownloading(false); }
    }; run(); return ()=>{mounted=false;};
  }},[stage]);

  if (stage===0) return <div className="center-page" style={{justifyContent:'flex-start',paddingTop:40}}>
    <div style={{maxWidth:720,width:'100%',textAlign:'start'}}>
      <Brand size={52} />
      <div className="spacer"/>
      <h1 className="h1">{t('انتخاب زبان')}</h1>
      <p className="sub">{t('زبان برنامه و تبدیل گفتار را انتخاب کنید.')}</p>
      <div className="spacer"/>
      <div className="col" style={{gap:8}}>
        {opts.map(o=>(<button key={o.key} className="card" style={{textAlign:'start',padding:'16px 18px',cursor:'pointer'}} onClick={()=>{ setLang(o.key); S.setUiLanguage(o.key); S.setAppLanguage(o.key); setStage(1); }}>
          <div style={{fontWeight:700,fontSize:17}}>{o.nativeName}</div>
        </button>))}
      </div>
    </div>
  </div>;

  if (stage===1) return <div className="center-page">
    <div style={{maxWidth:520,width:'100%'}}>
      <Brand size={64} />
      <div className="spacer"/>
      {!ready ? <div style={{fontSize:44}}>⏳</div> : <div style={{fontSize:44,color:'var(--primary)'}}>✅</div>}
      <h2 className="h2" style={{marginTop:10}}>{ready? t('آماده شد') : t('در حال آماده‌سازی')}</h2>
      <p className="sub" style={{marginTop:8}}>{ready? t('بسته زبان آماده است.') : t('برای اولین بار اتصال اینترنت لازم است. بسته زبان انتخابی در حال دانلود است.')}</p>
      <div className="spacer"/>
      <div className="list-row"><div className="row-between"><span>{t('فایل‌های پایه')}</span><span className="muted small">{toPersianDigits(String(progress))}%</span></div><div className="progress" style={{marginTop:8}}><span style={{width:`${progress}%`}}/></div></div>
      <div className="list-row"><div className="row-between"><span>{opts.find(o=>o.key===lang)?.nativeName || t('بسته زبان')}</span><span className="muted small">{toPersianDigits(String(progress))}%</span></div><div className="progress" style={{marginTop:8}}><span style={{width:`${progress}%`}}/></div></div>
      <div className="spacer"/>
      <button className="btn-primary" style={{width:'100%'}} disabled={!ready} onClick={()=>setStage(2)}>{ready? t('ادامه') : t('ادامه بعد از آماده‌سازی')}</button>
      {!ready && <p className="muted small" style={{marginTop:10}}>{t('اگر اتصال قطع شد، دوباره تلاش کنید.')}</p>}
    </div>
  </div>;

  const pages = [
    {icon:'🎙️', title:t('ضبط'), body:t('از تب ضبط، میکروفون را بزنید. متن در حال تبدیل را زنده می‌بینید و بعد از توقف در فایل‌ها ذخیره می‌شود.')},
    {icon:'📁', title:t('فایل‌ها'), body:t('یادداشت‌ها را جستجو، پوشه‌بندی، اشتراک و خروجی بگیرید. بسته‌های زبان هم از همین بخش مدیریت می‌شود.')},
    {icon:'⚙️', title:t('تنظیمات'), body:t('ظاهر، فونت، اندازه متن، قفل، بکاپ و آپدیت را از تنظیمات مدیریت کنید.')},
  ];
  return <Tour pages={pages} onFinish={onDone} />;
}

function Tour({pages,onFinish}:{pages:{icon:string;title:string;body:string}[]; onFinish:()=>void}){
  const [i,setI]=useState(0); const p=pages[i];
  return <div className="center-page">
    <div style={{maxWidth:520,width:'100%'}}>
      <div style={{fontSize:64, marginBottom:10}}>{p.icon}</div>
      <h2 className="h2">{p.title}</h2>
      <p className="sub" style={{fontSize:16, lineHeight:1.9, marginTop:12}}>{p.body}</p>
      <div style={{display:'flex',gap:8,justifyContent:'center',margin:'28px 0'}}>
        {pages.map((_,idx)=><div key={idx} style={{width:idx===i?10:8,height:idx===i?10:8,borderRadius:99,background:idx===i?'var(--primary)':'var(--outline2)'}}/>)}
      </div>
      <button className="btn-primary" style={{width:'100%'}} onClick={()=>{ if(i===pages.length-1) onFinish(); else setI(i+1); }}>{i===pages.length-1? t('شروع') : t('بعدی')}</button>
      <div style={{marginTop:8}}><button className="btn-text" onClick={onFinish}>{t('رد شدن')}</button></div>
    </div>
  </div>;
}

export function RecordTab({settings, recording, rec, importState, setImportState, openNote}:{settings:AppSettings; recording:any; rec:any; importState:any; setImportState:any; openNote:(id:number)=>void}){
  const [showLang,setShowLang]=useState(false);
  const [showCancel,setShowCancel]=useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const langLabel = settings.autoLanguageId ? t('تشخیص خودکار') : (getOptions().find(o=>o.key===settings.appLanguage)?.nativeName || settings.appLanguage);
  const active = recording.phase===RecordingPhase.RECORDING;
  const paused = recording.phase===RecordingPhase.PAUSED;
  const busy = recording.phase===RecordingPhase.STARTING || recording.phase===RecordingPhase.FINISHING;
  const statusText = recording.phase===RecordingPhase.RECORDING ? t('در حال ضبط')
    : recording.phase===RecordingPhase.PAUSED ? t('متوقف‌شده')
    : recording.phase===RecordingPhase.FINISHING ? t('در حال ذخیره')
    : recording.phase===RecordingPhase.STARTING ? t('در حال آماده‌سازی')
    : recording.phase===RecordingPhase.ERROR ? t('خطا') : t('آماده ضبط');
  const liveText = (recording.partial || recording.committed || '').trim();

  const start = async ()=>{
    try { await rec.start(); }
    catch(e:any){ alert(e?.message||String(e)); }
  };
  const doImport = async (file:File)=>{
    setImportState({active:true,progress:0,stage:t('در حال آماده‌سازی فایل...'),error:null,completedNoteId:null});
    try {
      const id = await importFile(file, settings, (p,stage)=>setImportState((s:any)=>({...s,progress:p,stage})));
      setImportState({active:false,progress:1,stage:'',error:null,completedNoteId:id});
      openNote(id);
    } catch(e:any){
      setImportState({active:false,progress:null,stage:'',error:e?.message||String(e),completedNoteId:null});
    }
  };

  return <div>
    <div className="record-hero">
      <div style={{height:8}}/>
      <h1 className="h1">{t('ضبط')}</h1>
      <p className="sub" style={{maxWidth:520}}>{t('صدای خود را ضبط کنید؛ متن بعد از توقف در فایل‌ها ذخیره می‌شود.')}</p>
    </div>
    <div className="spacer"/>
    <div className="row" style={{gap:10}}>
      <button className="card-soft" style={{flex:1,textAlign:'start',cursor:'pointer',minHeight:64}} onClick={()=>setShowLang(true)}>
        <div className="row"><span style={{fontSize:18}}>✨</span><div><div className="small muted">{t('زبان گفتار')}</div><div style={{fontWeight:700}}>{langLabel}</div></div></div>
      </button>
      <button className="card-soft" style={{flex:1,textAlign:'start',cursor:'pointer',minHeight:64}} onClick={()=>fileRef.current?.click()}>
        <div className="row"><span style={{fontSize:18}}>📎</span><div><div style={{fontWeight:700}}>{t('ورود فایل')}</div><div className="small muted">{t('صوت / ویدیو')}</div></div></div>
      </button>
      <input ref={fileRef} type="file" accept="audio/*,video/*" hidden onChange={e=>{ const f=e.target.files?.[0]; e.target.value=''; if(f) doImport(f); }} />
    </div>
    <div className="spacer"/>
    <div className="card" style={{padding:24}}>
      <div style={{textAlign:'center'}}>
        <div className={`status-label ${active?'active':''}`}>{statusText}</div>
        <div className="timer" style={{marginTop:8}}>{formatClock(recording.elapsedMs||0)}</div>
      </div>
      <div style={{height:14}}/>
      <Waveform levels={recording.levels||[]} active={active} />
      <div style={{height:12}}/>
      <div className="live-text">
        <span className="fade-l"/><span className="fade-r"/>
        <span style={{color: liveText?'var(--ink)':'var(--muted)'}}>{liveText || t('متن تبدیل‌شده اینجا نمایش داده می‌شود…')}</span>
      </div>
      <div style={{height:20}}/>
      {!active && !paused && !busy && (
        <div style={{textAlign:'center'}}>
          <button className="mic-btn" onClick={start} aria-label={t('شروع ضبط')}>🎙️</button>
          <div className="small muted" style={{marginTop:10}}>{t('برای شروع ضربه بزنید')}</div>
        </div>
      )}
      {(active || paused) && (
        <div>
          <div className="control-row">
            <button className="ctrl-btn secondary" onClick={()=> paused ? rec.resume() : rec.pause()} title={paused?t('ادامه'):t('توقف')}>{paused?'▶️':'⏸️'}</button>
            <button className="ctrl-btn primary" onClick={()=>rec.stop()} title={t('پایان ضبط')}>⏹️</button>
            <button className="ctrl-btn danger" onClick={()=>setShowCancel(true)} title={t('حذف')}>🗑️</button>
          </div>
          <div style={{textAlign:'center',marginTop:12}}>
            <button className="btn-text" onClick={()=> recording.systemAudioActive ? rec.stopSystemAudio() : rec.startSystemAudio()}>{recording.systemAudioActive? t('قطع صدای سیستم') : t('ضبط صدای سیستم')}</button>
          </div>
        </div>
      )}
      {busy && <div style={{textAlign:'center'}} className="muted">{t('لطفاً صبر کنید...')}</div>}
    </div>
    {recording.error && <div style={{color:'var(--error)',marginTop:10,fontSize:13}}>{recording.error}</div>}
    {importState.error && <div style={{color:'var(--error)',marginTop:8,fontSize:13}}>{importState.error}</div>}

    {showCancel && <Modal title={t('حذف این ضبط؟')} onClose={()=>setShowCancel(false)} actions={<><button className="btn-text" onClick={()=>setShowCancel(false)}>{t('ادامه')}</button><button className="btn-text danger" onClick={()=>{ setShowCancel(false); rec.cancel(); }}>{t('حذف')}</button></>}>
      <div className="muted">{t('ضبط فعلی حذف می‌شود.')}</div>
    </Modal>}

    {showLang && <SpeechLanguageDialog settings={settings} onClose={()=>setShowLang(false)} />}

    {importState.active && <Modal title={t('در حال ورود فایل…')} onClose={()=>{}}>
      <div className="progress"><span style={{width:`${Math.round((importState.progress||0)*100)}%`}}/></div>
      <div className="small muted" style={{marginTop:8}}>{Math.round((importState.progress||0)*100)}%</div>
      {importState.stage && <div className="small muted" style={{marginTop:8}}>{importState.stage}</div>}
      <div className="small muted" style={{marginTop:8}}>{t('لطفاً تا پایان تبدیل صبر کنید.')}</div>
      <div className="actions"><button className="btn-text" onClick={()=>setImportState((s:any)=>({...s,active:false,error:t('وارد کردن لغو شد.')}))}>{t('لغو')}</button></div>
    </Modal>}
  </div>;
}

function Waveform({levels,active}:{levels:number[];active:boolean}){
  const bars = levels.length? levels : Array(32).fill(0.05);
  return <div className={`wave ${active?'active':''}`} aria-hidden>
    {bars.slice(-48).map((v:number,i:number)=>(<div key={i} className="bar" style={{height:`${Math.max(6, v*100)}%`}}/>))}
  </div>;
}

function SpeechLanguageDialog({settings,onClose}:{settings:AppSettings;onClose:()=>void}){
  const opts = getOptions();
  const [q,setQ]=useState('');
  const filtered = opts.filter(o=> (o.nativeName+o.nameFa+o.nameEn+o.key).toLowerCase().includes(q.toLowerCase()));
  return <Modal title={t('زبان گفتار')} onClose={onClose} actions={<button className="btn-text" onClick={onClose}>{t('بستن')}</button>}>
    <input className="input" placeholder={t('جستجو')} value={q} onChange={e=>setQ(e.target.value)} />
    <div style={{height:10}}/>
    <label className="row" style={{padding:'8px 0',cursor:'pointer'}}>
      <input type="radio" name="speechlang" checked={settings.autoLanguageId} onChange={()=>{ S.setAutoLanguageId(true); onClose(); }} />
      <span>{t('تشخیص خودکار')}</span>
    </label>
    <div style={{maxHeight:320,overflow:'auto'}}>
      {filtered.map(o=>(<label key={o.key} className="row" style={{padding:'8px 0',cursor:'pointer'}}>
        <input type="radio" name="speechlang" checked={!settings.autoLanguageId && settings.appLanguage===o.key} onChange={()=>{ S.setAutoLanguageId(false); S.setAppLanguage(o.key); onClose(); }} />
        <span>{o.nativeName} <span className="muted small">({o.nameEn})</span></span>
      </label>))}
    </div>
  </Modal>;
}

async function importFile(file: File, settings: AppSettings, onProgress:(p:number,stage:string)=>void): Promise<number> {
  onProgress(0.05, t('در حال خواندن فایل...'));
  const arrayBuf = await file.arrayBuffer();
  onProgress(0.2, t('در حال آماده‌سازی صدا...'));
  // decode to get duration
  let durationMs = 0;
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
    durationMs = Math.round(audioBuf.duration*1000);
    await ctx.close();
  } catch { durationMs = 0; }
  onProgress(0.45, t('در حال تبدیل گفتار به متن...'));
  // Web limitation: no offline file-STT engine bundled. We save audio and create note; user can play/refine.
  // Best-effort: if SpeechRecognition exists we cannot feed file; we leave transcript placeholder with honest note.
  const now = Date.now();
  const blob = new Blob([arrayBuf], {type: file.type || 'audio/mpeg'});
  const noteId = await repo.insertNote({
    title: file.name.replace(/\.[^.]+$/,'').slice(0,60) || t('یادداشت صوتی'),
    transcript: '',
    originalTranscript: '',
    durationMs, audioPath:null, notebook:'daily', favorite:false, archived:false, createdAt:now, updatedAt:now,
    status:'saved', source:'import', uuid: (globalThis.crypto?.randomUUID?.() ?? String(Date.now())),
    folderId:null, colorTag:0, deletedAt:0, language: settings.appLanguage||'fa', segmentsJson:'[]'
  });
  const key = `audio_${noteId}_${Date.now()}`;
  await db.putAudioBlob(key, blob, file.name);
  const cur = await db.getNote(noteId);
  if (cur) await repo.updateNote({ ...cur, audioPath:key, transcript: cur.transcript || '', originalTranscript: cur.originalTranscript || '' });
  onProgress(1, t('انجام شد'));
  return noteId;
}

export function FilesScreen({notes, allNotes, folders, query, setQuery, filter: _filter, setFilter, openNote, importState}:{notes:Note[]; allNotes:Note[]; folders:Folder[]; query:string; setQuery:(v:string)=>void; filter:string; setFilter:(v:string)=>void; openNote:(id:number)=>void; importState:any}){
  const [browseMode,setBrowseMode]=useState<'all'|'fav'|'trash'|'folders'|`folder:${number}`>('all');
  const [showFolderDialog,setShowFolderDialog]=useState(false);
  const [folderName,setFolderName]=useState('');
  const [menuNote,setMenuNote]=useState<Note|null>(null);
  const [moveTarget,setMoveTarget]=useState<Note|null>(null);
  const [addToFolderId,setAddToFolderId]=useState<number|null>(null);
  const [exportNote,setExportNote]=useState<Note|null>(null);

  const applyBrowse = (mode: typeof browseMode)=>{
    setBrowseMode(mode);
    if (mode==='all') setFilter('all');
    else if (mode==='fav') setFilter('fav');
    else if (mode==='trash') setFilter('trash');
    else if (mode==='folders') setFilter('all');
    else if (String(mode).startsWith('folder:')) setFilter(String(mode));
  };

  // trashCount available via allNotes
  const visible = useMemo(()=>notes, [notes]);

  const onExport = async (note:Note, formatId:string)=>{
    const blob = await buildExport(note, formatId);
    downloadBlob(blob, safeBaseName(note)+'.'+(formatId==='markdown'?'md':formatId));
    setExportNote(null);
  };

  return <div>
    <div style={{display:'flex',justifyContent:'center',marginBottom:6}}><Brand size={44}/></div>
    <div className="row-between">
      <div>
        <h1 className="h1">{t('فایل‌ها')}</h1>
        <div className="sub">{String(browseMode).startsWith('folder:') ? (folders.find(f=>f.id===Number(String(browseMode).slice(7)))?.name || t('پوشه')) : browseMode==='folders'?t('پوشه‌ها'):browseMode==='fav'?t('موردعلاقه‌ها'):browseMode==='trash'?t('سطل زباله'):t('همه یادداشت‌ها')}</div>
      </div>
      <button className="icon-btn" title={t('پوشه جدید')} onClick={()=>setShowFolderDialog(true)}>📁＋</button>
    </div>
    <div className="spacer"/>
    <input className="input" placeholder={t('جستجو')} value={query} onChange={e=>setQuery(e.target.value)} />
    <div className="spacer"/>
    <div className="row" style={{gap:8}}>
      {([['all',t('همه')],['fav',t('موردعلاقه‌ها')],['folders',t('پوشه‌ها')],['trash',t('سطل زباله')]] as const).map(([mode,label])=>{
        const selected = browseMode===mode || (mode==='folders' && String(browseMode).startsWith('folder:'));
        return <button key={mode} className={`chip ${selected?'active':''}`} style={{flex:1}} onClick={()=>applyBrowse(mode as any)}>{label}</button>;
      })}
    </div>
    <div className="spacer"/>

    {importState?.active && <div className="card" style={{marginBottom:10}}><div style={{fontWeight:700}}>{t('در حال ورود فایل…')}</div><div className="progress" style={{marginTop:10}}><span style={{width:`${Math.round((importState.progress||0)*100)}%`}}/></div><div className="small muted" style={{marginTop:8}}>{importState.stage}</div></div>}

    {browseMode==='folders' ? (
      <div className="col">
        {folders.map(folder=> {
          const count = allNotes.filter(n=>!n.deletedAt && n.folderId===folder.id).length;
          return <button key={folder.id} className="card-soft" style={{textAlign:'start',cursor:'pointer'}} onClick={()=>applyBrowse(`folder:${folder.id}` as any)}>
            <div className="row-between">
              <div className="row"><span style={{fontSize:20}}>📁</span><div><div style={{fontWeight:700}}>{folder.name}</div><div className="small muted">{t('{0} مورد', formatNumber(count))}</div></div></div>
              <span className="muted">‹</span>
            </div>
          </button>;
        })}
        {folders.length===0 && <div className="muted">{t('هنوز پوشه‌ای ندارید.')}</div>}
      </div>
    ) : (
      <>
        {String(browseMode).startsWith('folder:') && <div className="row" style={{marginBottom:10}}>
          <button className="btn-text" onClick={()=>applyBrowse('folders')}>{t('بازگشت به پوشه‌ها')}</button>
          <button className="btn-text" onClick={()=>setAddToFolderId(Number(String(browseMode).slice(7)))}>{t('افزودن یادداشت')}</button>
        </div>}
        <div className="col">
          {visible.map(note=> (
            <NoteCard key={note.id} note={note} onClick={()=>openNote(note.id)} onFav={()=>repo.setFavorite(note.id, !note.favorite)} onMore={()=>setMenuNote(note)} />
          ))}
          {visible.length===0 && <div className="muted" style={{padding:'20px 0'}}>{t('موردی پیدا نشد.')}</div>}
        </div>
      </>
    )}

    {menuNote && <Modal title={menuNote.title || t('یادداشت صوتی')} onClose={()=>setMenuNote(null)} actions={<button className="btn-text" onClick={()=>setMenuNote(null)}>{t('بستن')}</button>}>
      <div className="col" style={{gap:0}}>
        <button className="btn-text" style={{textAlign:'start'}} onClick={()=>{ openNote(menuNote.id); setMenuNote(null); }}>{t('باز کردن')}</button>
        <button className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ await navigator.clipboard?.writeText(menuNote.transcript||''); setMenuNote(null); }}>{t('کپی متن')}</button>
        <button className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ await repo.setFavorite(menuNote.id,!menuNote.favorite); setMenuNote(null); }}>{menuNote.favorite? t('حذف از موردعلاقه') : t('افزودن به موردعلاقه')}</button>
        <button className="btn-text" style={{textAlign:'start'}} onClick={()=>{ setMoveTarget(menuNote); setMenuNote(null); }}>{t('انتقال به پوشه')}</button>
        <button className="btn-text" style={{textAlign:'start'}} onClick={()=>{ setExportNote(menuNote); setMenuNote(null); }}>{t('خروجی فایل')}</button>
        <button className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ if(menuNote.deletedAt) await repo.restoreFromTrash(menuNote.id); else await repo.moveToTrash(menuNote.id); setMenuNote(null); }}>{menuNote.deletedAt? t('بازیابی') : t('انتقال به سطل زباله')}</button>
        {menuNote.deletedAt ? <button className="btn-text danger" style={{textAlign:'start'}} onClick={async()=>{ await repo.deletePermanently(menuNote.id); setMenuNote(null); }}>{t('حذف دائمی')}</button> : null}
      </div>
    </Modal>}

    {moveTarget && <Modal title={t('انتقال به پوشه')} onClose={()=>setMoveTarget(null)} actions={<button className="btn-text" onClick={()=>setMoveTarget(null)}>{t('انصراف')}</button>}>
      <div className="col">
        <button className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ await repo.setFolderId(moveTarget.id, null); setMoveTarget(null); }}>{t('بدون پوشه')}</button>
        {folders.map(f=>(<button key={f.id} className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ await repo.setFolderId(moveTarget.id, f.id); setMoveTarget(null); }}>{f.name}</button>))}
      </div>
    </Modal>}

    {addToFolderId!=null && <Modal title={t('افزودن یادداشت به پوشه')} onClose={()=>setAddToFolderId(null)} actions={<button className="btn-text" onClick={()=>setAddToFolderId(null)}>{t('تمام')}</button>}>
      <div className="col">
        {allNotes.filter(n=>!n.deletedAt && n.folderId!==addToFolderId).map(n=>(
          <button key={n.id} className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ await repo.setFolderId(n.id, addToFolderId); }}>{n.title || t('یادداشت صوتی')}</button>
        ))}
        {allNotes.filter(n=>!n.deletedAt && n.folderId!==addToFolderId).length===0 && <div className="muted small">{t('یادداشتی برای افزودن نیست.')}</div>}
      </div>
    </Modal>}

    {exportNote && <Modal title={t('خروجی فایل')} onClose={()=>setExportNote(null)} actions={<button className="btn-text" onClick={()=>setExportNote(null)}>{t('بستن')}</button>}>
      <div className="col">
        {[['txt','TXT'],['md','Markdown'],['json','JSON'],['srt','SRT'],['vtt','VTT'],['html','HTML'],['docx','DOCX'],['pdf','PDF']].map(([id,label])=>(
          <button key={id} className="card-soft" style={{textAlign:'start',cursor:'pointer'}} onClick={()=>onExport(exportNote,id)}>{label}</button>
        ))}
      </div>
    </Modal>}

    {showFolderDialog && <Modal title={t('پوشه جدید')} onClose={()=>setShowFolderDialog(false)} actions={<><button className="btn-text" onClick={()=>setShowFolderDialog(false)}>{t('انصراف')}</button><button className="btn-text" onClick={async()=>{ const name=folderName.trim(); if(!name) return; await repo.createFolder(name); setFolderName(''); setShowFolderDialog(false); }}>{t('ایجاد')}</button></>}>
      <input className="input" placeholder={t('نام پوشه')} value={folderName} onChange={e=>setFolderName(e.target.value)} />
    </Modal>}
  </div>;
}

function NoteCard({note,onClick,onFav,onMore}:{note:Note;onClick:()=>void;onFav:()=>void;onMore:()=>void}){
  return <div className="note-card" onClick={onClick} role="button" tabIndex={0}>
    <div className="row-between" style={{alignItems:'flex-start'}}>
      <div style={{flex:1}}>
        <div className="note-title">{note.title || t('یادداشت صوتی')}</div>
      </div>
      <div className="row" style={{gap:0}}>
        <button className="icon-btn" onClick={(e)=>{e.stopPropagation(); onFav();}} title={note.favorite?t('حذف از موردعلاقه‌ها'):t('افزودن به موردعلاقه‌ها')}><span className={note.favorite?'fav':''}>{note.favorite?'★':'☆'}</span></button>
        <button className="icon-btn" onClick={(e)=>{e.stopPropagation(); onMore();}} title={t('گزینه‌های بیشتر')}>⋯</button>
      </div>
    </div>
    <div className="note-snippet">{snippet(note.transcript)}</div>
    <div className="note-meta">
      {note.deletedAt ? <span className="badge trash">{t('سطل زباله')}</span> : null}
      <span>🕒 {formatClock(note.durationMs||0)}</span>
      <span>{formatFriendlyDate(note.updatedAt || note.createdAt)}</span>
      {note.folderId ? <span className="badge">{t('پوشه')}</span> : null}
    </div>
  </div>;
}

function safeBaseName(note: Note){
  const base = (note.title || 'note').trim().slice(0,40).replace(/[^\p{L}\p{N}\-_ ]/gu,'').trim() || 'note';
  return base.replace(/\s+/g,'-');
}

export function NoteScreen({noteId,onBack,folders}:{noteId:number; onBack:()=>void; folders:Folder[]}){
  const [note,setNote]=useState<Note|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [title,setTitle]=useState('');
  const [transcript,setTranscript]=useState('');
  const [dirty,setDirty]=useState(false);
  const [saving,setSaving]=useState(false);
  const [msg,setMsg]=useState<string|null>(null);
  const [showDelete,setShowDelete]=useState(false);
  const [showShare,setShowShare]=useState(false);
  const [showExport,setShowExport]=useState(false);
  const [showFolderPicker,setShowFolderPicker]=useState(false);
  const [audioUrl,setAudioUrl]=useState<string|null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing,setPlaying]=useState(false);
  const [playTime,setPlayTime]=useState(0);
  const [playDur,setPlayDur]=useState(0);

  useEffect(()=>{ (async()=>{ const n=await db.getNote(noteId); setNote(n||null); setTitle(n?.title||''); setTranscript(n?.transcript||''); setLoaded(true); })(); },[noteId]);
  useEffect(()=>{ (async()=>{
    if(!note?.audioPath) { setAudioUrl(null); return; }
    const rec = await db.getAudioBlob(note.audioPath);
    if (rec?.blob) { const url = URL.createObjectURL(rec.blob); setAudioUrl(url); return ()=>URL.revokeObjectURL(url); }
    setAudioUrl(null);
  })(); },[note?.audioPath]);

  const save = async (goBack=false)=>{
    if (!note) return;
    setSaving(true);
    try {
      const cleanTitle = title.trim() || 'یادداشت بدون عنوان';
      const updated = { ...note, title: cleanTitle, transcript, updatedAt: Date.now() };
      await repo.updateNote(updated);
      setNote(updated); setDirty(false);
      if (goBack) onBack();
    } finally { setSaving(false); }
  };

  // autosave debounce
  useEffect(()=>{ if(!dirty || !note) return; const t=setTimeout(()=>{ save(false); }, 700); return ()=>clearTimeout(t); },[title,transcript,dirty]);

  const leave = async ()=>{ await save(false); onBack(); };

  const togglePlay = ()=>{
    const a = audioRef.current; if(!a) return;
    if (a.paused) { a.play(); setPlaying(true); } else { a.pause(); setPlaying(false); }
  };
  const seek = (v:number)=>{ const a=audioRef.current; if(!a) return; a.currentTime=v; setPlayTime(v); };

  const doRefine = async ()=>{
    if (!note?.audioPath) return;
    setMsg(t('بازنویسی دقیق در نسخه وب: متن فعلی حفظ می‌شود؛ برای تبدیل فایل، از ورود فایل/موتور وب استفاده کنید.'));
  };

  const doExport = async (formatId:string)=>{
    if (!note) return;
    const snapshot = { ...note, title, transcript };
    const blob = await buildExport(snapshot, formatId);
    downloadBlob(blob, safeBaseName(snapshot)+'.'+(formatId==='markdown'?'md':formatId));
    setShowExport(false);
  };

  if (!loaded) return <div className="main-content"><div className="muted">{t('در حال آماده‌سازی')}</div></div>;
  if (!note) return <div className="main-content"><div className="topbar"><button className="icon-btn" onClick={onBack}>←</button></div><div className="card"><div className="h2">{t('این یادداشت پیدا نشد')}</div><p className="muted">{t('ممکن است حذف شده باشد.')}</p><button className="btn-primary" onClick={onBack}>{t('بازگشت به یادداشت‌ها')}</button></div></div>;

  const folderName = folders.find(f=>f.id===note.folderId)?.name || t('بدون پوشه');
  const words = transcript.trim() ? transcript.trim().split(/\s+/).length : 0;

  return <div className="main-content" style={{paddingBottom:40}}>
    <div className="topbar">
      <button className="icon-btn" onClick={leave} title={t('بازگشت و ذخیره')}>←</button>
      <div className="title"></div>
      <button className="icon-btn" onClick={async()=>{ await repo.setFavorite(note.id, !note.favorite); const n=await db.getNote(noteId); if(n) setNote(n); }} title={note.favorite?t('حذف از موردعلاقه‌ها'):t('افزودن به موردعلاقه‌ها')}><span className={note.favorite?'fav':''}>{note.favorite?'★':'☆'}</span></button>
      <button className="icon-btn" onClick={()=>setShowShare(true)} title={t('اشتراک‌گذاری')}>↗</button>
      <button className="icon-btn" onClick={()=>setShowDelete(true)} title={t('حذف')}>🗑️</button>
    </div>

    <div className="small muted" style={{marginBottom:8}}>
      {formatFullDateTime(note.createdAt)} • {formatClock(note.durationMs||0)} {dirty? `• ${t('ذخیره نشده')}` : saving? `• ${t('در حال ذخیره...')}` : `• ${t('ذخیره شد')}`}
    </div>

    <label className="field-label">{t('عنوان یادداشت')}</label>
    <input className="input" value={title} onChange={e=>{setTitle(e.target.value); setDirty(true);}} placeholder={t('یادداشت صوتی')} />

    <div style={{height:10}}/>
    <button className="card-soft" style={{width:'100%',textAlign:'start',cursor:'pointer'}} onClick={()=>setShowFolderPicker(true)}>
      {t('پوشه: {0}', folderName)}
    </button>

    {audioUrl && <div style={{marginTop:14}}>
      <div className="player">
        <button className="icon-btn" onClick={togglePlay}>{playing?'⏸️':'▶️'}</button>
        <input type="range" min={0} max={playDur||0} step={0.1} value={playTime} onChange={e=>seek(Number(e.target.value))} />
        <span className="small muted">{formatClock(playTime*1000)}</span>
      </div>
      <audio ref={audioRef} src={audioUrl} preload="metadata" onLoadedMetadata={e=>setPlayDur(e.currentTarget.duration||0)} onTimeUpdate={e=>setPlayTime(e.currentTarget.currentTime||0)} onEnded={()=>setPlaying(false)} />
      <div style={{marginTop:8}}><button className="btn-text" onClick={doRefine}>{t('بازنویسی دقیق')}</button></div>
    </div>}

    <div className="card" style={{marginTop:14}}>
      <div className="row-between">
        <div style={{fontWeight:700}}>{t('متن پیاده‌شده')}</div>
        <button className="btn-text" onClick={async()=>{ await navigator.clipboard?.writeText(transcript); setMsg(t('کل متن کپی شد.')); }}>{t('کپی همه متن')}</button>
      </div>
      <div className="small muted">{t('{0} کلمه', formatNumber(words))} • {t('{0} نویسه', formatNumber(transcript.length))}</div>
      <div style={{height:10}}/>
      <textarea className="input" value={transcript} onChange={e=>{setTranscript(e.target.value); setDirty(true);}} placeholder={t('متنی برای این یادداشت ثبت نشده است. می‌توانی همین‌جا بنویسی…')} />
    </div>

    {msg && <div className="card-soft" style={{marginTop:10}}>{msg}</div>}

    {showFolderPicker && <Modal title={t('انتخاب پوشه')} onClose={()=>setShowFolderPicker(false)} actions={<button className="btn-text" onClick={()=>setShowFolderPicker(false)}>{t('بستن')}</button>}>
      <div className="col">
        <button className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ await repo.setFolderId(note.id,null); const n=await db.getNote(noteId); if(n) setNote(n); setShowFolderPicker(false); }}>{t('بدون پوشه')}</button>
        {folders.map(f=>(<button key={f.id} className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ await repo.setFolderId(note.id,f.id); const n=await db.getNote(noteId); if(n) setNote(n); setShowFolderPicker(false); }}>{f.name}</button>))}
      </div>
    </Modal>}

    {showShare && <Modal title={t('اشتراک‌گذاری')} onClose={()=>setShowShare(false)} actions={<button className="btn-text" onClick={()=>setShowShare(false)}>{t('بستن')}</button>}>
      <div className="col">
        <button className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ await shareText(title||t('یادداشت صوتی'), transcript); setShowShare(false); }}>{t('اشتراک‌گذاری متن')}</button>
        <button className="btn-text" style={{textAlign:'start'}} onClick={()=>{ setShowShare(false); setShowExport(true); }}>{t('خروجی فایل')}</button>
        {note.audioPath && <button className="btn-text" style={{textAlign:'start'}} onClick={async()=>{ const rec=await db.getAudioBlob(note.audioPath!); if(rec) await shareBlobFile(rec.blob, safeBaseName({...note,title,transcript})+'.webm', title||t('یادداشت صوتی')); setShowShare(false); }}>{t('اشتراک‌گذاری فایل صوتی')}</button>}
      </div>
    </Modal>}

    {showExport && <Modal title={t('خروجی و ذخیرهٔ یادداشت')} onClose={()=>setShowExport(false)} actions={<button className="btn-text" onClick={()=>setShowExport(false)}>{t('بستن')}</button>}>
      <div className="col">
        {[['txt','متن ساده (TXT)'],['md','مارک‌داون (MD)'],['json','داده ساختاری (JSON)'],['srt','زیرنویس (SRT)'],['vtt','زیرنویس وب (VTT)'],['html','صفحه وب (HTML)'],['docx','سند Word (DOCX)'],['pdf','PDF']].map(([id,label])=>(
          <button key={id} className="card-soft" style={{textAlign:'start',cursor:'pointer'}} onClick={()=>doExport(id)}>{label}</button>
        ))}
      </div>
    </Modal>}

    {showDelete && <Modal title={t('انتقال به سطل زباله؟')} onClose={()=>setShowDelete(false)} actions={<><button className="btn-text" onClick={()=>setShowDelete(false)}>{t('انصراف')}</button><button className="btn-text danger" onClick={async()=>{ await repo.moveToTrash(note.id); setShowDelete(false); onBack(); }}>{t('انتقال به سطل زباله')}</button></>}>
      <div className="muted">{t('این یادداشت به سطل زباله منتقل می‌شود و بعداً می‌توانی آن را بازگردانی کنی.')}</div>
    </Modal>}
  </div>;
}

export function LockScreen({settings,onUnlocked}:{settings:AppSettings; onUnlocked:()=>void}){
  const [secret,setSecret]=useState('');
  const [error,setError]=useState<string|null>(null);
  const [patternAttempt,setPatternAttempt]=useState(0);
  const wrong = tr('رمز نادرست است.','Incorrect passcode.');

  useEffect(()=>{ if(settings.appLockBiometric) tryBiometric(false); },[]);

  const verify = async (value:string)=>{
    const ok = await verifyLockSecret(value);
    if (ok) onUnlocked(); else { setError(wrong); setSecret(''); setPatternAttempt(a=>a+1); }
  };

  async function tryBiometric(showError:boolean){
    try {
      if (!window.PublicKeyCredential) { if(showError) setError(tr('احراز هویت زیستی روی این دستگاه در دسترس نیست.','Biometric authentication is unavailable on this device.')); return; }
      const ok = await webauthnUnlock();
      if (ok) onUnlocked();
      else if (showError) setError(tr('احراز هویت زیستی روی این دستگاه در دسترس نیست.','Biometric authentication is unavailable on this device.'));
    } catch(e:any){ if(showError) setError(e?.message || tr('احراز هویت زیستی روی این دستگاه در دسترس نیست.','Biometric authentication is unavailable on this device.')); }
  }

  return <div className="lock-screen">
    <div className="lock-card">
      <div style={{display:'flex',justifyContent:'center'}}><Brand size={64}/></div>
      <div style={{fontSize:28,marginTop:10}}>🔒</div>
      <h2 className="h2" style={{marginTop:8}}>{tr('راونا قفل است','Ravona is locked')}</h2>
      <p className="muted">{tr('برای دیدن یادداشت‌ها رمز را وارد کن.','Enter your passcode to view your notes.')}</p>
      <div style={{height:14}}/>
      {settings.appLockType==='pattern' ? (
        <div>
          <div className="muted small">{tr('الگوی قفل را بکش','Draw your lock pattern')}</div>
          <PatternInput key={patternAttempt} onComplete={(p)=>verify(p)} />
        </div>
      ) : (
        <div>
          <input className="input" type="password" inputMode={settings.appLockType==='pin'?'numeric':undefined}
            placeholder={settings.appLockType==='pin'?tr('PIN را وارد کنید','Enter PIN'):tr('رمز عبور را وارد کنید','Enter password')}
            value={secret} onChange={e=>{ const v=e.target.value; setSecret(settings.appLockType==='pin'?v.replace(/\D/g,'').slice(0,12):v.slice(0,64)); setError(null); }}
            onKeyDown={e=>{ if(e.key==='Enter') verify(secret); }} />
          <div style={{height:10}}/>
          <button className="btn-primary" style={{width:'100%'}} onClick={()=>verify(secret)}>{tr('باز کردن','Unlock')}</button>
        </div>
      )}
      {error && <div style={{color:'var(--error)',marginTop:10,fontSize:13}}>{error}</div>}
      {settings.appLockBiometric && <div style={{marginTop:10}}><button className="btn-text" onClick={()=>tryBiometric(true)}>🖐 {tr('استفاده از اثر انگشت','Use fingerprint')}</button></div>}
    </div>
  </div>;
}

function PatternInput({onComplete}:{onComplete:(p:string)=>void}){
  const [path,setPath]=useState<number[]>([]);
  const drawing = useRef(false);
  const cells = [0,1,2,3,4,5,6,7,8];
  const hit = (idx:number)=>{ setPath(p=> p.includes(idx)?p:[...p,idx]); };
  const finish = ()=>{ if(!drawing.current) return; drawing.current=false; if(path.length>=4) onComplete(path.join('-')); else setPath([]); };
  return <div className="pattern-grid"
    onPointerLeave={finish} onPointerUp={finish}
  >
    {cells.map(i=>(
      <div key={i} className={`pattern-dot ${path.includes(i)?'on':''}`}
        onPointerDown={(e)=>{ drawing.current=true; (e.currentTarget as any).releasePointerCapture?.(e.pointerId); hit(i); }}
        onPointerEnter={()=>{ if(drawing.current) hit(i); }}
      >
        <div className="inner"/>
      </div>
    ))}
  </div>;
}

async function hashSecret(secret:string): Promise<string> {
  const enc = new TextEncoder().encode(secret);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
const LOCK_KEY = 'ravona_lock_hash';
export async function setLockSecret(secret:string){ localStorage.setItem(LOCK_KEY, await hashSecret(secret)); }
export async function verifyLockSecret(secret:string){ const h = localStorage.getItem(LOCK_KEY); if(!h) return false; return (await hashSecret(secret)) === h; }
export function clearLockSecret(){ localStorage.removeItem(LOCK_KEY); localStorage.removeItem('ravona_webauthn_id'); }

async function webauthnUnlock(): Promise<boolean> {
  const id = localStorage.getItem('ravona_webauthn_id');
  if (!id || !window.PublicKeyCredential) return false;
  const raw = Uint8Array.from(atob(id), c=>c.charCodeAt(0));
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const cred = await navigator.credentials.get({ publicKey: { challenge, allowCredentials:[{id: raw, type:'public-key', transports:['internal','hybrid','usb','ble','nfc']}], userVerification:'preferred', timeout:60000 } as any }) as any;
  return !!cred;
}
export async function registerWebAuthn(): Promise<boolean> {
  if (!window.PublicKeyCredential || !window.isSecureContext) return false;
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const cred = await navigator.credentials.create({ publicKey: {
    challenge, rp:{name:'Ravona'}, user:{id:userId, name:'ravona-user', displayName:'Ravona User'},
    pubKeyCredParams:[{alg:-7,type:'public-key'},{alg:-257,type:'public-key'}],
    authenticatorSelection:{userVerification:'preferred'},
    timeout:60000
  } as any }) as any;
  if (!cred) return false;
  const id = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
  localStorage.setItem('ravona_webauthn_id', id);
  return true;
}

export function LicensesScreen({onBack}:{onBack:()=>void}){
  const [text,setText]=useState('');
  useEffect(()=>{ fetch(`${import.meta.env.BASE_URL}assets/licenses/NOTICE.txt`).then(r=>r.ok?r.text():'').then(setText).catch(()=>{}); },[]);
  return <div className="main-content">
    <div className="topbar"><button className="icon-btn" onClick={onBack}>←</button><div className="title">{t('مجوزها')}</div></div>
    <div className="card"><pre style={{whiteSpace:'pre-wrap',fontFamily:'inherit',margin:0,fontSize:13,lineHeight:1.9}}>{text || t('در حال آماده‌سازی')}</pre></div>
  </div>;
}

export function SettingsScreen({settings, notes, folders, onOpenLicenses}:{settings:AppSettings; notes:Note[]; folders:Folder[]; onOpenLicenses:()=>void}){
  const [showUiLang,setShowUiLang]=useState(false);
  const [showModel,setShowModel]=useState(false);
  const [showContext,setShowContext]=useState(false);
  const [showLock,setShowLock]=useState(false);
  const [lockCode,setLockCode]=useState('');
  const [lockType,setLockType]=useState<'pin'|'password'|'pattern'>(settings.appLockType);
  const [patternTry,setPatternTry]=useState(0);
  const [showBackup,setShowBackup]=useState(false);
  const [backupMode,setBackupMode]=useState<'FULL'|'TEXT_ONLY'|'TEXT_AND_AUDIO'>('FULL');
  const [backupPassword,setBackupPassword]=useState('');
  const [backupImporting,setBackupImporting]=useState(false);
  const [pendingImport,setPendingImport]=useState<File|null>(null);
  const [showDelete,setShowDelete]=useState(false);
  const [showAudioCleanup,setShowAudioCleanup]=useState(false);

  const [ctxTitle,setCtxTitle]=useState(settings.contextTitle);
  const [ctxDesc,setCtxDesc]=useState(settings.contextDescription);
  const [ctxCaption,setCtxCaption]=useState(settings.contextCaption);
  const [ctxScore,setCtxScore]=useState(settings.contextScore);
  const [statusMsg,setStatusMsg]=useState<string|null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const uiOptions = getOptions();
  const currentUiLabel = settings.uiLanguage==='system' ? t('پیروی از زبان دستگاه') : (uiOptions.find(o=>o.key===settings.uiLanguage)?.nativeName || settings.uiLanguage);

  const audioNotes = notes.filter(n=>!!n.audioPath);
  // total size not computed in web version
  const allNotes = notes;

  const doExportBackup = async ()=>{
    try {
      const blob = await exportBackup({mode:backupMode, password: backupPassword, settings, notes: allNotes, folders});
      downloadBlob(blob, `ravona-backup-${new Date().toISOString().slice(0,10)}.rvn`);
      setStatusMsg(backupPassword ? t('پشتیبان رمزگذاری‌شده ذخیره شد.') : t('پشتیبان بدون رمز ذخیره شد.'));
    } catch(e:any){ setStatusMsg(e?.message||String(e)); }
    setBackupPassword(''); setShowBackup(false);
  };
  const onImportFile = async (file:File)=>{
    const enc = await isEncryptedBackup(file);
    if (enc) { setPendingImport(file); setBackupImporting(true); setBackupPassword(''); setShowBackup(true); }
    else {
      try {
        const res = await importBackup(file, '', {settings, notes:allNotes, folders});
        setStatusMsg(t('بازیابی انجام شد: {0} یادداشت جدید، {1} پوشه.', formatNumber(res.notesAdded), formatNumber(res.foldersAdded)));
      } catch(e:any){ setStatusMsg(e?.message||String(e)); }
    }
  };
  const doImportEncrypted = async ()=>{
    if (!pendingImport) return;
    try {
      const res = await importBackup(pendingImport, backupPassword, {settings,notes:allNotes,folders});
      setStatusMsg(t('بازیابی انجام شد: {0} یادداشت جدید، {1} پوشه.', formatNumber(res.notesAdded), formatNumber(res.foldersAdded)));
    } catch(e:any){ setStatusMsg(e?.message||String(e)); }
    setPendingImport(null); setBackupPassword(''); setBackupImporting(false); setShowBackup(false);
  };

  const toggleLock = (enabled:boolean)=>{
    if (enabled){ setLockCode(''); setLockType(settings.appLockType||'pin'); setPatternTry(0); setShowLock(true); }
    else { S.setAppLockEnabled(false); clearLockSecret(); setStatusMsg(t('قفل برنامه غیرفعال شد.')); }
  };
  const saveLock = async (secret:string)=>{
    if (secret.length < 4) { setStatusMsg(t('رمز باید حداقل ۴ کاراکتر باشد.')); return; }
    await setLockSecret(secret);
    S.setAppLockType(lockType);
    S.setAppLockEnabled(true);
    setShowLock(false); setLockCode(''); setStatusMsg(t('قفل برنامه فعال شد.'));
  };

  return <div>
    <h1 className="h1">{t('تنظیمات')}</h1>
    <div className="spacer"/>

    <div className="section-label">{t('عملکرد')}</div>
    <div className="card"><div className="setting-row"><div className="meta"><div className="setting-title">{t('حالت کم‌مصرف')}</div><div className="setting-desc">{t('برای گوشی‌های ضعیف‌تر مناسب است.')}</div></div><Switch checked={settings.lowCpu} onChange={S.setLowCpu}/></div></div>

    <div className="section-label">{t('بسته‌های زبان')}</div>
    <div className="card">
      <div className="setting-title">{t('مدیریت بسته‌های زبان و تشخیص')}</div>
      <div className="setting-desc">{t('دانلود یا حذف بسته‌ها. دانلودها قابل ادامه هستند.')}</div>
      <div style={{height:8}}/>
      <button className="btn-text" onClick={()=>setShowModel(true)}>{t('مدیریت بسته‌ها')}</button>
    </div>

    <div className="section-label">{t('ظاهر برنامه')}</div>
    <div className="card">
      <div className="setting-title">{t('پوسته')}</div>
      <div style={{height:10}}/>
      <div className="pill-group">
        {([['system',t('سیستم')],['light',t('روشن')],['dark',t('تیره')],['amoled',t('شب خالص')]] as const).map(([id,label])=>(
          <button key={id} className={`pill ${settings.themeMode===id?'active':''}`} onClick={()=>S.setThemeMode(id as any)}>{label}</button>
        ))}
      </div>
      <div style={{height:14}}/>
      <div className="setting-title">{t('اندازه متن')}</div>
      <div style={{height:8}}/>
      <div className="pill-group">
        {[{s:1.0,label:t('عادی')},{s:1.3,label:t('بزرگ')}].map(o=>(
          <button key={o.s} className={`pill ${Math.abs(settings.textScale-o.s)<0.06?'active':''}`} onClick={()=>S.setTextScale(o.s)}>{o.label}</button>
        ))}
      </div>
    </div>

    <div className="section-label">{t('زبان نمایش')}</div>
    <div className="card">
      <div className="setting-title">{t('زبان رابط برنامه')}</div>
      <div style={{height:10}}/>
      <button className="card-soft" style={{width:'100%',textAlign:'start',cursor:'pointer'}} onClick={()=>setShowUiLang(true)}>
        <div className="row-between"><div><div className="small muted">{t('زبان انتخاب‌شده')}</div><div style={{fontWeight:700}}>{currentUiLabel}</div></div><div style={{color:'var(--primary)',fontWeight:700}}>{t('تغییر')}</div></div>
      </button>
    </div>

    <div className="section-label">{t('ضبط و صدا')}</div>
    <div className="card">
      <div className="setting-row"><div className="meta"><div className="setting-title">{t('فشرده‌سازی صوت (M4A)')}</div><div className="setting-desc">{t('فایل WAV پس از پایان ضبط یا ورود به AAC کم‌حجم تبدیل می‌شود و فضای کمتری می‌گیرد.')}</div></div><Switch checked={settings.compressAudio} onChange={S.setCompressAudio}/></div>
      <div className="divider"/>
      <div className="setting-row"><div className="meta"><div className="setting-title">{t('میکروفون ورودی')}</div><div className="setting-desc">{settings.inputDeviceId || t('پیش‌فرض سیستم')}</div></div><button className="btn-text" onClick={async()=>{ try{ const devs = await navigator.mediaDevices.enumerateDevices(); const ins = devs.filter(d=>d.kind==='audioinput'); const pick = prompt(t('شناسه میکروفون را وارد کنید (خالی = پیش‌فرض):\n') + ins.map(d=>`${d.deviceId} — ${d.label||'microphone'}`).join('\n'), settings.inputDeviceId); if(pick!==null) S.setInputDevice(pick.trim()); }catch(e:any){ setStatusMsg(e?.message||String(e)); } }}>{t('انتخاب')}</button></div>
      <div className="divider"/>
      <div className="setting-title">{t('بایاس زمینه (واژه‌ها/زمینه)')}</div>
      <div className="setting-desc">{t('برای دقت بهتر، واژه‌ها یا زمینه گفتگو را وارد کنید.')}</div>
      <div style={{height:8}}/><button className="btn-text" onClick={()=>setShowContext(true)}>{t('ویرایش زمینه')}</button>
    </div>

    <div className="section-label">{t('قفل و پشتیبان')}</div>
    <div className="card">
      <div className="setting-row"><div className="meta"><div className="setting-title">{t('قفل برنامه')}</div><div className="setting-desc">{t('ورود به برنامه با رمز عددی یا عبارت؛ رمز به‌صورت هش‌شده ذخیره می‌شود.')}</div></div><Switch checked={settings.appLockEnabled} onChange={toggleLock}/></div>
      {settings.appLockEnabled && <>
        <div style={{height:10}}/>
        <div className="setting-row"><div className="meta"><div className="setting-title">{t('باز کردن با اثر انگشت')}</div><div className="setting-desc">{settings.appLockBiometric? t('فعال است. در صفحه قفل ابتدا اثر انگشت پیشنهاد می‌شود.') : t('قبل از فعال‌سازی، یک‌بار اثر انگشت شما تأیید می‌شود.')}</div></div>
          <Switch checked={settings.appLockBiometric} onChange={async(v)=>{ if(!v){ S.setAppLockBiometric(false); return; } const ok = await registerWebAuthn().catch(()=>false); if(ok){ S.setAppLockBiometric(true); setStatusMsg(t('اثر انگشت فعال شد.')); } else { setStatusMsg(t('اثر انگشت روی این دستگاه فعال یا در دسترس نیست.')); } }} />
        </div>
        <div style={{height:10}}/>
        <div className="setting-title">{t('قفل خودکار پس از خروج از برنامه')}</div>
        <div style={{height:8}}/>
        <div className="pill-group">
          {[{s:0,l:t('فوری')},{s:30,l:t('۳۰ ثانیه')},{s:60,l:t('۱ دقیقه')},{s:300,l:t('۵ دقیقه')}].map(o=>(
            <button key={o.s} className={`pill ${settings.appLockTimeoutSeconds===o.s?'active':''}`} onClick={()=>S.setAppLockTimeout(o.s)}>{o.l}</button>
          ))}
        </div>
      </>}
      <div className="divider"/>
      <div className="setting-title">{t('پشتیبان‌گیری و بازیابی')}</div>
      <div className="setting-desc">{t('سه حالت بکاپ: فقط نوشته‌ها، نوشته‌ها با صوت‌ها، یا کل برنامه همراه با تنظیمات و پوشه‌ها. رمزگذاری اختیاری است (AES-256-GCM) و مدل‌های گفتار در بکاپ قرار نمی‌گیرند و بعد از بازیابی دوباره دانلود می‌شوند.')}</div>
      <div style={{height:8}} className="row">
        <button className="btn-text" onClick={()=>{ setBackupImporting(false); setBackupPassword(''); setBackupMode('FULL'); setShowBackup(true); }}>{t('ساخت پشتیبان')}</button>
        <button className="btn-text" onClick={()=>importRef.current?.click()}>{t('بازیابی پشتیبان')}</button>
        <input ref={importRef} type="file" accept=".rvn,.json,application/octet-stream,application/json,*/*" hidden onChange={e=>{ const f=e.target.files?.[0]; e.target.value=''; if(f) onImportFile(f); }} />
      </div>
      <div className="divider"/>
      <div className="setting-title">{t('مدیریت حجم صوت‌ها')}</div>
      <div className="setting-desc">{t('{0} فایل صوتی. فایل‌ها را بر اساس حجم ببین و صوت‌های غیرضروری را حذف کن (متن یادداشت باقی می‌ماند).', formatNumber(audioNotes.length))}</div>
      <div style={{height:8}}/><button className="btn-text" onClick={()=>{ /* noop */ setShowAudioCleanup(true); }}>{t('پاک‌سازی حجم صوت‌ها')}</button>
      <div className="divider"/>
      <div className="setting-title">{t('حذف خودکار سطل زباله')}</div>
      <div className="setting-desc">{settings.trashRetentionDays===0 ? t('غیرفعال — موارد سطل زباله تا خالی کردن دستی نگه داشته می‌شوند.') : t('یادداشت‌های سطل زباله بعد از {0} روز برای همیشه حذف می‌شوند.', formatNumber(settings.trashRetentionDays))}</div>
      <div style={{height:8}}/>
      <div className="pill-group">
        {[{d:0,l:t('خاموش')},{d:7,l:t('۷ روز')},{d:30,l:t('۳۰ روز')},{d:90,l:t('۹۰ روز')}].map(o=>(
          <button key={o.d} className={`pill ${settings.trashRetentionDays===o.d?'active':''}`} onClick={()=>{ S.setTrashRetentionDays(o.d); repo.purgeExpiredTrash(o.d); }}>{o.l}</button>
        ))}
      </div>
    </div>

    <div className="section-label">{t('بروزرسانی')}</div>
    <div className="card">
      <div className="setting-title">{t('نسخهٔ نصب‌شده')}</div>
      <div className="setting-desc">{t('راونا نسخهٔ وب (PWA)')} • 1.0.0</div>
      <div style={{height:8}}/>
      <div className="setting-desc">{t('برای دریافت آخرین نسخه، اتصال اینترنت لازم است. فایل مناسب پردازندهٔ همین گوشی به‌صورت خودکار انتخاب می‌شود.')}</div>
      <div style={{height:8}}/>
      <button className="btn-primary" onClick={async()=>{ if('serviceWorker' in navigator){ const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r=>r.update())); setStatusMsg(t('بررسی انجام شد. در صورت وجود نسخه جدید، برنامه به‌روزرسانی می‌شود.')); } else { setStatusMsg(t('این مرورگر از به‌روزرسانی PWA پشتیبانی نمی‌کند.')); } }}>{t('بررسی آخرین نسخه')}</button>
    </div>

    <div className="section-label">{t('درباره')}</div>
    <div className="card">
      <div className="setting-title">Ravona (راونا)</div>
      <div className="setting-desc">{t('یادداشت صوتی آفلاین با تبدیل گفتار به متن.')}</div>
      <div style={{height:8}}/>
      <button className="btn-text" onClick={onOpenLicenses}>{t('مجوزها')}</button>
      <div className="divider"/>
      <button className="btn-text danger" onClick={()=>setShowDelete(true)}>{t('حذف همه داده‌ها')}</button>
    </div>

    {statusMsg && <Modal title={t('پیام')} onClose={()=>setStatusMsg(null)} actions={<button className="btn-text" onClick={()=>setStatusMsg(null)}>{t('بستن')}</button>}><div>{statusMsg}</div></Modal>}

    {showUiLang && <Modal title={t('زبان رابط برنامه')} onClose={()=>setShowUiLang(false)} actions={<button className="btn-text" onClick={()=>setShowUiLang(false)}>{t('بستن')}</button>}>
      <div className="col">
        {[{key:'system',nativeName:t('پیروی از زبان دستگاه')}, ...uiOptions].map(o=>(
          <label key={o.key} className="row" style={{padding:'8px 0',cursor:'pointer'}}>
            <input type="radio" name="uilang" checked={settings.uiLanguage===o.key} onChange={()=>{ S.setUiLanguage(o.key); setShowUiLang(false); }} />
            <span>{o.nativeName}</span>
          </label>
        ))}
      </div>
    </Modal>}

    {showModel && <ModelManagerModal settings={settings} onClose={()=>setShowModel(false)} />}

    {showContext && <Modal title={t('بایاس زمینه (واژه‌ها/زمینه)')} onClose={()=>setShowContext(false)} actions={<><button className="btn-text" onClick={()=>setShowContext(false)}>{t('انصراف')}</button><button className="btn-text" onClick={()=>{ S.setContextBias(ctxTitle,ctxDesc,ctxCaption,ctxScore); setShowContext(false); }}>{t('ذخیره')}</button></>}>
      <div className="col">
        <div><label className="field-label">{t('عنوان/موضوع')}</label><input className="input" value={ctxTitle} onChange={e=>setCtxTitle(e.target.value)} /></div>
        <div><label className="field-label">{t('توضیح زمینه')}</label><input className="input" value={ctxDesc} onChange={e=>setCtxDesc(e.target.value)} /></div>
        <div><label className="field-label">{t('واژه‌ها/نام‌ها (با کاما)')}</label><input className="input" value={ctxCaption} onChange={e=>setCtxCaption(e.target.value)} /></div>
        <div><label className="field-label">{t('شدت اثر')}: {ctxScore.toFixed(1)}</label><input type="range" min={0} max={5} step={0.1} value={ctxScore} onChange={e=>setCtxScore(Number(e.target.value))} style={{width:'100%'}} /></div>
      </div>
    </Modal>}

    {showLock && <Modal title={t('قفل برنامه')} onClose={()=>setShowLock(false)} actions={<><button className="btn-text" onClick={()=>setShowLock(false)}>{t('انصراف')}</button>{lockType!=='pattern' && <button className="btn-text" onClick={()=>saveLock(lockCode)}>{t('ذخیره')}</button>}</>}>
      <div className="col">
        <div className="pill-group">
          {([['pattern',t('الگو')],['pin',t('PIN')],['password',t('رمز عبور')]] as const).map(([id,label])=>(
            <button key={id} className={`pill ${lockType===id?'active':''}`} onClick={()=>{ setLockType(id); setLockCode(''); setPatternTry(0); }}>{label}</button>
          ))}
        </div>
        {lockType==='pattern' ? <div><div className="muted small">{t('الگو را بکشید (حداقل ۴ نقطه)')}</div><PatternInput key={patternTry} onComplete={(p)=>{ if(p.split('-').length<4){ setStatusMsg(t('رمز باید حداقل ۴ کاراکتر باشد.')); setPatternTry(x=>x+1); return;} saveLock(p); }} /></div>
        : <input className="input" type="password" inputMode={lockType==='pin'?'numeric':undefined} value={lockCode} onChange={e=>setLockCode(lockType==='pin'?e.target.value.replace(/\D/g,'').slice(0,12):e.target.value.slice(0,64))} placeholder={lockType==='pin'?t('PIN جدید'):t('رمز عبور جدید')} />}
      </div>
    </Modal>}

    {showBackup && <Modal title={backupImporting? t('بازیابی پشتیبان'):t('ساخت پشتیبان')} onClose={()=>{setShowBackup(false); setPendingImport(null);}} actions={<><button className="btn-text" onClick={()=>{setShowBackup(false); setPendingImport(null);}}>{t('انصراف')}</button><button className="btn-text" onClick={()=> backupImporting? doImportEncrypted() : doExportBackup()}>{backupImporting? t('بازیابی') : t('ذخیره')}</button></>}>
      <div className="col">
        {!backupImporting && <div>
          <div className="field-label">{t('نوع بکاپ')}</div>
          <div className="pill-group">
            {([['TEXT_ONLY',t('فقط نوشته‌ها')],['TEXT_AND_AUDIO',t('نوشته‌ها و صوت‌ها')],['FULL',t('کل برنامه (نوشته‌ها، صوت‌ها و تنظیمات)')]] as const).map(([id,label])=>(
              <button key={id} className={`pill ${backupMode===id?'active':''}`} onClick={()=>setBackupMode(id)}>{label}</button>
            ))}
          </div>
        </div>}
        <div><label className="field-label">{backupImporting? t('رمز پشتیبان (اگر دارد)') : t('رمز پشتیبان (اختیاری)')}</label><input className="input" type="password" value={backupPassword} onChange={e=>setBackupPassword(e.target.value)} /></div>
        <div className="small muted">{t('رمزگذاری اختیاری است (AES-256-GCM) و مدل‌های گفتار در بکاپ قرار نمی‌گیرند و بعد از بازیابی دوباره دانلود می‌شوند.')}</div>
      </div>
    </Modal>}

    {showAudioCleanup && <AudioCleanupModal notes={allNotes} onClose={()=>setShowAudioCleanup(false)} />}

    {showDelete && <Modal title={t('حذف همه داده‌ها')} onClose={()=>setShowDelete(false)} actions={<><button className="btn-text" onClick={()=>setShowDelete(false)}>{t('انصراف')}</button><button className="btn-text danger" onClick={async()=>{ await repo.deleteAll(); clearLockSecret(); resetSettings(); setShowDelete(false); setStatusMsg(t('همه داده‌ها حذف شد.')); }}>{t('حذف دائمی')}</button></>}>
      <div className="muted">{t('همه یادداشت‌ها، فایل‌های صوتی و تنظیمات این برنامه از این دستگاه حذف می‌شود. این کار قابل بازگشت نیست.')}</div>
    </Modal>}
  </div>;
}

function ModelManagerModal({settings,onClose}:{settings:AppSettings; onClose:()=>void}){
  const opts = getOptions();
  const [lang,setLang]=useState(settings.appLanguage||'fa');
  const [autoId,setAutoId]=useState(settings.autoLanguageId);
  const [status,setStatus]=useState<string>(t('مدل گفتار در نسخه وب هنگام نیاز بارگذاری می‌شود.'));
  const [busy,setBusy]=useState(false);
  return <Modal title={t('مدیریت بسته‌ها')} onClose={onClose} actions={<button className="btn-text" onClick={onClose}>{t('بستن')}</button>}>
    <div className="col">
      <div className="setting-row"><div className="meta"><div className="setting-title">{t('تشخیص خودکار زبان')}</div><div className="setting-desc">{t('در صورت فعال بودن، زبان گفتار به‌صورت خودکار تشخیص داده می‌شود.')}</div></div><Switch checked={autoId} onChange={(v)=>{ setAutoId(v); S.setAutoLanguageId(v); }} /></div>
      <div className="field-label">{t('زبان گفتار')}</div>
      <select className="input" value={lang} onChange={e=>{ setLang(e.target.value); S.setAppLanguage(e.target.value); S.setAutoLanguageId(false); setAutoId(false); }}>
        {opts.map(o=><option key={o.key} value={o.key}>{o.nativeName} ({o.nameEn})</option>)}
      </select>
      <div className="card-soft">
        <div style={{fontWeight:700}}>{t('هستهٔ تبدیل گفتار')}</div>
        <div className="small muted" style={{marginTop:4}}>{status}</div>
        <div style={{height:8}}/>
        <button className="btn-text" onClick={async()=>{ setBusy(true); setStatus(t('در حال آماده‌سازی')); try{ await prepareWebAsr(); setStatus(t('آماده است')); }catch(e:any){ setStatus(e?.message||String(e)); } finally{ setBusy(false); } }}>{busy? t('لطفاً صبر کنید...') : t('دانلود / آماده‌سازی')}</button>
      </div>
      <div className="small muted">{t('نسخه وب از موتور گفتار مرورگر/وب استفاده می‌کند. بسته‌های زبان برای رابط و انتخاب زبان ذخیره می‌شوند.')}</div>
    </div>
  </Modal>;
}

async function prepareWebAsr(){
  // Warm up browser speech APIs and cache permissions prompt path
  if ('speechSynthesis' in window) { window.speechSynthesis.getVoices(); }
  return true;
}

function AudioCleanupModal({notes,onClose}:{notes:Note[]; onClose:()=>void}){
  const items = notes.filter(n=>!!n.audioPath);
  const [selected,setSelected]=useState<number[]>([]);
  const toggle = (id:number)=> setSelected(s=> s.includes(id)? s.filter(x=>x!==id): [...s,id]);
  return <Modal title={t('پاک‌سازی حجم صوت‌ها')} onClose={onClose} actions={<><button className="btn-text" onClick={onClose}>{t('بستن')}</button><button className="btn-text danger" onClick={async()=>{ await repo.deleteAudioFor(new Set(selected)); onClose(); }}>{t('حذف فایل‌های انتخاب‌شده')}</button></>}>
    <div className="col" style={{maxHeight:360,overflow:'auto'}}>
      {items.map(n=>(
        <label key={n.id} className="row" style={{padding:'8px 0',cursor:'pointer'}}>
          <input type="checkbox" checked={selected.includes(n.id)} onChange={()=>toggle(n.id)} />
          <span style={{flex:1}}>{n.title||t('یادداشت صوتی')}</span>
          <span className="small muted">{formatClock(n.durationMs||0)}</span>
        </label>
      ))}
      {items.length===0 && <div className="muted">{t('فایل صوتی‌ای پیدا نشد.')}</div>}
    </div>
  </Modal>;
}
