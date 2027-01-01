import type { Note, Folder } from '../domain/models';
import { makeUuid } from '../domain/models';
import * as db from './db';
import { suggestTitle } from '../utils/persian';

type Listener = () => void;
const listeners = new Set<Listener>();
let _notes: Note[] = [];
let _folders: Folder[] = [];
let loaded = false;

function emit(){ listeners.forEach(l=>l()); }
export function subscribe(l: Listener){ listeners.add(l); return ()=>listeners.delete(l); }
export function getNotes(){ return _notes; }
export function getFolders(){ return _folders; }

export async function refresh(){
  _notes = await db.getAllNotes();
  _folders = await db.getFolders();
  loaded = true;
  emit();
}
export async function ensureLoaded(){ if(!loaded) await refresh(); }

export async function getById(id:number){ return db.getNote(id); }

export async function insertNote(note: Omit<Note,'id'> & {id?:number}): Promise<number> {
  const row: Note = { ...note, id: note.id || 0, uuid: note.uuid || makeUuid() } as Note;
  const id = await db.putNote(row);
  await refresh();
  return id;
}
export async function updateNote(note: Note): Promise<Note> {
  const stamped = { ...note, updatedAt: Date.now() };
  await db.putNote(stamped);
  await refresh();
  return stamped;
}
export async function updateContent(id:number, title:string, transcript:string){
  const cur = await db.getNote(id); if(!cur) return;
  const cleanTitle = title.trim() || 'یادداشت بدون عنوان';
  if (cur.title === cleanTitle && cur.transcript === transcript) return;
  await db.putNote({ ...cur, title: cleanTitle, transcript, updatedAt: Date.now() });
  await refresh();
}
export async function setFavorite(id:number, favorite:boolean){ const cur=await db.getNote(id); if(!cur) return; await db.putNote({...cur,favorite,updatedAt:Date.now()}); await refresh(); }
export async function setArchived(id:number, archived:boolean){ const cur=await db.getNote(id); if(!cur) return; await db.putNote({...cur,archived,updatedAt:Date.now()}); await refresh(); }
export async function setFolderId(id:number, folderId:number|null){ const cur=await db.getNote(id); if(!cur) return; await db.putNote({...cur,folderId,updatedAt:Date.now()}); await refresh(); }
export async function setColorTag(id:number, colorTag:number){ const cur=await db.getNote(id); if(!cur) return; await db.putNote({...cur,colorTag:Math.max(0,Math.min(7,colorTag)),updatedAt:Date.now()}); await refresh(); }
export async function moveToTrash(id:number){ const cur=await db.getNote(id); if(!cur) return; await db.putNote({...cur,deletedAt:Date.now(),updatedAt:Date.now()}); await refresh(); }
export async function restoreFromTrash(id:number){ const cur=await db.getNote(id); if(!cur) return; await db.putNote({...cur,deletedAt:0,updatedAt:Date.now()}); await refresh(); }
export async function deletePermanently(id:number): Promise<boolean> {
  const cur = await db.getNote(id);
  await db.deleteNote(id);
  if (cur?.audioPath) await db.deleteAudioBlob(cur.audioPath);
  await refresh();
  return true;
}
export async function emptyTrash(){
  const all = await db.getAllNotes();
  for (const n of all.filter(n=> (n.deletedAt||0)>0)) { await db.deleteNote(n.id); if(n.audioPath) await db.deleteAudioBlob(n.audioPath); }
  await refresh();
}
export async function purgeExpiredTrash(days:number){
  if (days<=0) return;
  const cutoff = Date.now() - days*24*60*60*1000;
  const all = await db.getAllNotes();
  const expired = all.filter(n => (n.deletedAt||0)>0 && n.deletedAt < cutoff);
  if (!expired.length) return;
  for (const n of expired){ await db.deleteNote(n.id); if(n.audioPath) await db.deleteAudioBlob(n.audioPath); }
  await refresh();
}
export async function deleteAudioFor(ids: Set<number>): Promise<number> {
  let removed = 0;
  const all = await db.getAllNotes();
  for (const n of all) {
    if (!ids.has(n.id) || !n.audioPath) continue;
    const blob = await db.getAudioBlob(n.audioPath);
    if (blob) removed++;
    await db.deleteAudioBlob(n.audioPath);
    await db.putNote({...n, audioPath:null, updatedAt: Date.now()});
  }
  await refresh();
  return removed;
}
export async function createFolder(name:string, parentId:number|null=null, colorTag=0): Promise<number> {
  const clean = name.trim().slice(0,60) || 'پوشهٔ بی‌نام';
  const safeParent = parentId && _folders.some(f=>f.id===parentId) ? parentId : null;
  const id = await db.putFolder({ id:0, name: clean, parentId: safeParent, colorTag: Math.max(0,Math.min(7,colorTag)), createdAt: Date.now() });
  await refresh();
  return id;
}
export async function updateFolder(folder: Folder){
  await db.putFolder({ ...folder, name: folder.name.trim().slice(0,60) || 'پوشهٔ بی‌نام', colorTag: Math.max(0,Math.min(7,folder.colorTag)) });
  await refresh();
}
export async function deleteFolderById(id:number){
  await db.deleteFolder(id);
  // detach notes and children
  const all = await db.getAllNotes();
  for (const n of all) { if (n.folderId === id) await db.putNote({...n, folderId:null}); }
  const folders = await db.getFolders();
  for (const f of folders) { if (f.parentId === id) await db.deleteFolder(f.id); }
  // detach notes of deleted children too
  const all2 = await db.getAllNotes();
  for (const n of all2){ if (n.folderId && ! (await db.getFolders()).some(f=>f.id===n.folderId)) await db.putNote({...n, folderId:null}); }
  await refresh();
}
export async function deleteAll(){
  const all = await db.getAllNotes();
  for (const n of all){ if(n.audioPath) await db.deleteAudioBlob(n.audioPath); }
  await db.clearAllNotes();
  await db.clearFolders();
  await db.clearAudio();
  await refresh();
}
export async function applyRefinedTranscript(id:number, newTranscript:string){
  const cur = await db.getNote(id); if(!cur) return;
  const titleWasAuto = cur.title === suggestTitle(cur.originalTranscript);
  const newTitle = titleWasAuto ? suggestTitle(newTranscript) : cur.title;
  await db.putNote({...cur, title:newTitle, transcript:newTranscript, originalTranscript:newTranscript, updatedAt:Date.now()});
  await refresh();
}
export async function recoverInterruptedRecordings(){
  const all = await db.getAllNotes();
  for (const n of all){ if(n.status==='recording'){ await db.putNote({...n, status:'saved', updatedAt:Date.now()}); } }
  await refresh();
}

export async function upsertNoteRaw(note: Note): Promise<'added'|'skipped'> {
  const all = await db.getAllNotes();
  if (note.uuid && all.some(n=>n.uuid===note.uuid)) return 'skipped';
  await db.putNote({ ...note, id: note.id || 0 });
  return 'added';
}
export async function upsertFolderRaw(folder: Folder): Promise<'added'|'skipped'> {
  const all = await db.getFolders();
  // dedupe by name+parent+createdAt heuristic
  if (all.some(f=>f.name===folder.name && (f.parentId||null)===(folder.parentId||null) && f.createdAt===folder.createdAt)) return 'skipped';
  await db.putFolder({ ...folder, id: folder.id || 0 });
  return 'added';
}
