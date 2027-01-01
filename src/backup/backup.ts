import type { AppSettings, Folder, Note } from '../domain/models';
import * as db from '../data/db';
import * as repo from '../data/repo';

const MAGIC = new TextEncoder().encode('RVNBACK1');
const PLAIN = new TextEncoder().encode('RVNBACKP');
const ITER = 120000;
const SALT = 16; const IV = 12;

function toB64(bytes: Uint8Array): string { let s=''; bytes.forEach(b=>s+=String.fromCharCode(b)); return btoa(s); }
function fromB64(b64:string): Uint8Array { const bin=atob(b64); const out=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) out[i]=bin.charCodeAt(i); return out; }
function concat(...parts: Uint8Array[]){ const len=parts.reduce((a,b)=>a+b.length,0); const out=new Uint8Array(len); let o=0; for(const p of parts){ out.set(p,o); o+=p.length; } return out; }

async function deriveKey(password: string, salt: Uint8Array){
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password) as BufferSource, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', salt: salt as BufferSource, iterations: ITER, hash:'SHA-256'}, base, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}

async function encryptBytes(plain: Uint8Array, password: string): Promise<Uint8Array> {
  if (!password) throw new Error('رمز پشتیبان را وارد کن.');
  const salt = crypto.getRandomValues(new Uint8Array(SALT));
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const key = await deriveKey(password, salt);
  const enc = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv: iv as BufferSource, tagLength:128}, key, plain as BufferSource));
  return concat(MAGIC, salt, iv, enc);
}
async function decryptBytes(blob: Uint8Array, password: string): Promise<Uint8Array> {
  if (blob.length < MAGIC.length + SALT + IV + 16) throw new Error('فایل پشتیبان معتبر نیست.');
  for (let i=0;i<MAGIC.length;i++) if (blob[i]!==MAGIC[i]) throw new Error('این فایل، پشتیبان راونا نیست.');
  let pos = MAGIC.length;
  const salt = blob.slice(pos, pos+SALT); pos+=SALT;
  const iv = blob.slice(pos, pos+IV); pos+=IV;
  const data = blob.slice(pos);
  try {
    const key = await deriveKey(password, salt);
    const dec = await crypto.subtle.decrypt({name:'AES-GCM', iv: iv as BufferSource, tagLength:128}, key, data as BufferSource);
    return new Uint8Array(dec);
  } catch { throw new Error('رمز پشتیبان نادرست است یا فایل آسیب دیده.'); }
}

export type BackupMode = 'TEXT_ONLY'|'TEXT_AND_AUDIO'|'FULL';
const modeId = (m:BackupMode)=> m==='TEXT_ONLY'?1:m==='TEXT_AND_AUDIO'?2:3;

export async function exportBackup(opts: {mode:BackupMode; password:string; settings:AppSettings; notes:Note[]; folders:Folder[]}): Promise<Blob> {
  const includeAudio = opts.mode !== 'TEXT_ONLY';
  const folderArray = opts.folders.map(f=>({oldId:f.id, name:f.name, parentId:f.parentId ?? null, colorTag:f.colorTag||0, createdAt:f.createdAt||0}));
  const noteArray = [];
  for (const n of opts.notes) {
    const o: any = noteToJson(n);
    o.folderId = n.folderId ?? null;
    if (includeAudio && n.audioPath) {
      const rec = await db.getAudioBlob(n.audioPath);
      if (rec?.blob) {
        const bytes = new Uint8Array(await rec.blob.arrayBuffer());
        o.audioBase64 = toB64(bytes);
        o.audioExtension = (rec.name?.split('.').pop() || 'webm');
        o.audioMime = rec.mime || rec.blob.type || 'audio/webm';
      }
    }
    noteArray.push(o);
  }
  const payload: any = { schema:1, app:'ravona', mode: modeId(opts.mode), exportedAt: Date.now(), folders: folderArray, notes: noteArray };
  if (opts.mode === 'FULL') {
    const st = opts.settings;
    payload.settings = {
      themeMode: st.themeMode, largeText: st.largeText, appLanguage: st.appLanguage, uiLanguage: st.uiLanguage,
      compressAudio: st.compressAudio, autoLanguageId: st.autoLanguageId, trashRetentionDays: st.trashRetentionDays,
      contextTitle: st.contextTitle, contextDescription: st.contextDescription, contextCaption: st.contextCaption, contextScore: st.contextScore,
      lowCpu: st.lowCpu, saveAudio: st.saveAudio, textScale: st.textScale, inputDeviceId: st.inputDeviceId,
      appLockEnabled: st.appLockEnabled, appLockBiometric: st.appLockBiometric, appLockTimeoutSeconds: st.appLockTimeoutSeconds, appLockType: st.appLockType,
      onboardingDone: st.onboardingDone, languageSelected: st.languageSelected,
    };
  }
  const plain = new TextEncoder().encode(JSON.stringify(payload));
  const bytes = opts.password ? await encryptBytes(plain, opts.password) : concat(PLAIN, plain);
  return new Blob([bytes as unknown as BlobPart], {type:'application/octet-stream'});
}

export async function isEncryptedBackup(file: File): Promise<boolean> {
  const buf = new Uint8Array(await file.slice(0, MAGIC.length).arrayBuffer());
  if (buf.length < MAGIC.length) return false;
  for (let i=0;i<MAGIC.length;i++) if (buf[i]!==MAGIC[i]) return false;
  return true;
}

export async function importBackup(file: File, password: string, current: {settings:AppSettings;notes:Note[];folders:Folder[]}): Promise<{notesAdded:number;notesSkipped:number;foldersAdded:number;audioRestored:number}> {
  const raw = new Uint8Array(await file.arrayBuffer());
  let plainBytes: Uint8Array;
  const isEnc = raw.length>=MAGIC.length && MAGIC.every((b,i)=>raw[i]===b);
  const isPlain = raw.length>=PLAIN.length && PLAIN.every((b,i)=>raw[i]===b);
  if (isEnc) plainBytes = await decryptBytes(raw, password);
  else if (isPlain) plainBytes = raw.slice(PLAIN.length);
  else {
    // maybe raw json
    try { JSON.parse(new TextDecoder().decode(raw)); plainBytes = raw; } catch { throw new Error('این فایل، پشتیبان راونا نیست.'); }
  }
  const payload = JSON.parse(new TextDecoder().decode(plainBytes));
  if (!payload || payload.app !== 'ravona') throw new Error('این فایل، پشتیبان راونا نیست.');

  // folders
  const folderIdMap = new Map<number, number>();
  let foldersAdded = 0;
  const existingFolders = await db.getFolders();
  for (const f of (payload.folders||[])) {
    const oldId = Number(f.oldId||f.id||0);
    const name = String(f.name||'').trim() || 'پوشهٔ بی‌نام';
    const found = existingFolders.find(x=>x.name===name && (x.parentId||null)===null && Number(x.createdAt||0)===Number(f.createdAt||0));
    if (found) { if(oldId) folderIdMap.set(oldId, found.id); continue; }
    const newId = await db.putFolder({ id:0, name, parentId: null, colorTag: Number(f.colorTag||0), createdAt: Number(f.createdAt||Date.now()) });
    if(oldId) folderIdMap.set(oldId, newId);
    foldersAdded++;
  }
  // second pass for parent ids
  for (const f of (payload.folders||[])) {
    const oldId = Number(f.oldId||f.id||0); const newId = folderIdMap.get(oldId);
    const parentOld = f.parentId==null?null:Number(f.parentId);
    if (newId && parentOld!=null && folderIdMap.get(parentOld)) {
      const cur = (await db.getFolders()).find(x=>x.id===newId);
      if (cur) await db.putFolder({ ...cur, parentId: folderIdMap.get(parentOld)! });
    }
  }

  let notesAdded=0, notesSkipped=0, audioRestored=0;
  const existingNotes = await db.getAllNotes();
  for (const n of (payload.notes||[])) {
    const uuid = String(n.uuid||n.id||'');
    if (uuid && existingNotes.some(x=>x.uuid===uuid)) { notesSkipped++; continue; }
    const note: Note = {
      id:0,
      title: String(n.title||''),
      transcript: String(n.transcript||''),
      originalTranscript: String(n.originalTranscript||n.transcript||''),
      durationMs: Number(n.durationMs||0),
      audioPath: null,
      notebook: String(n.notebook||'daily'),
      favorite: !!n.favorite,
      archived: !!n.archived,
      createdAt: Number(n.createdAt||Date.now()),
      updatedAt: Number(n.updatedAt||Date.now()),
      status: 'saved',
      source: (n.source==='import'?'import':'mic'),
      uuid: uuid || (globalThis.crypto?.randomUUID?.() ?? String(Date.now()+Math.random())),
      folderId: n.folderId==null ? null : (folderIdMap.get(Number(n.folderId)) ?? null),
      colorTag: Number(n.colorTag||0),
      deletedAt: Number(n.deletedAt||0),
      language: String(n.language||''),
      segmentsJson: String(n.segmentsJson||'[]'),
    };
    const newId = await db.putNote(note);
    if (n.audioBase64) {
      try {
        const bytes = fromB64(String(n.audioBase64));
        const ext = String(n.audioExtension||'webm');
        const mime = String(n.audioMime || (ext==='wav'?'audio/wav':ext==='m4a'?'audio/mp4':'audio/webm'));
        const key = `audio_${newId}_${Date.now()}`;
        await db.putAudioBlob(key, new Blob([bytes as unknown as BlobPart], {type:mime}), `ravona-${newId}.${ext}`);
        const saved = await db.getNote(newId);
        if (saved) await db.putNote({ ...saved, audioPath:key });
        audioRestored++;
      } catch {}
    }
    notesAdded++;
  }

  if (payload.settings && payload.mode === 3) {
    const s = payload.settings;
    const {setSettings} = await import('../data/settings');
    setSettings({
      themeMode: s.themeMode || current.settings.themeMode,
      largeText: !!s.largeText,
      appLanguage: s.appLanguage || current.settings.appLanguage,
      uiLanguage: s.uiLanguage || current.settings.uiLanguage,
      compressAudio: s.compressAudio !== false,
      autoLanguageId: !!s.autoLanguageId,
      trashRetentionDays: Number(s.trashRetentionDays ?? 30),
      contextTitle: String(s.contextTitle||''),
      contextDescription: String(s.contextDescription||''),
      contextCaption: String(s.contextCaption||''),
      contextScore: Number(s.contextScore ?? 1.5),
      lowCpu: !!s.lowCpu,
      saveAudio: s.saveAudio !== false,
      textScale: Number(s.textScale || 1),
      languageSelected: s.languageSelected !== false,
      onboardingDone: s.onboardingDone !== false,
    });
  }

  await repo.refresh();
  return {notesAdded, notesSkipped, foldersAdded, audioRestored};
}

function noteToJson(note: Note){
  return {
    schemaVersion:1,
    id: note.uuid || String(note.id),
    uuid: note.uuid || String(note.id),
    title: note.title,
    transcript: note.transcript,
    originalTranscript: note.originalTranscript,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    durationMs: note.durationMs,
    notebook: note.notebook,
    favorite: note.favorite,
    archived: note.archived,
    status: note.status,
    source: note.source,
    folderId: note.folderId ?? null,
    colorTag: note.colorTag || 0,
    deletedAt: note.deletedAt || 0,
    language: note.language || '',
    segmentsJson: note.segmentsJson || '[]',
  };
}
