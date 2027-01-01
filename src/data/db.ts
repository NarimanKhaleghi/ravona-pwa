import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Note, Folder } from '../domain/models';

interface RavonaDB extends DBSchema {
  notes: { key: number; value: Note; indexes: { 'by-updated': number; 'by-uuid': string; 'by-deleted': number } };
  folders: { key: number; value: Folder; indexes: { 'by-name': string } };
  audio: { key: string; value: { key: string; blob: Blob; mime: string; name: string; createdAt: number } };
  meta: { key: string; value: any };
}

let _db: Promise<IDBPDatabase<RavonaDB>> | null = null;
export function db() {
  if (!_db) _db = openDB<RavonaDB>('ravona-pwa', 1, {
    upgrade(d) {
      const notes = d.createObjectStore('notes', { keyPath: 'id' });
      notes.createIndex('by-updated', 'updatedAt');
      notes.createIndex('by-uuid', 'uuid');
      notes.createIndex('by-deleted', 'deletedAt');
      const folders = d.createObjectStore('folders', { keyPath: 'id' });
      folders.createIndex('by-name', 'name');
      d.createObjectStore('audio', { keyPath: 'key' });
      d.createObjectStore('meta');
    }
  });
  return _db;
}

async function nextId(key: string): Promise<number> {
  const d = await db();
  const cur = (await d.get('meta', key)) as number | undefined;
  const id = (typeof cur === 'number' && cur > 0 ? cur : 0) + 1;
  await d.put('meta', id, key);
  return id;
}

export async function getAllNotes(): Promise<Note[]> {
  const all = await (await db()).getAll('notes');
  return all.sort((a,b)=> (b.updatedAt||0)-(a.updatedAt||0));
}
export async function getNote(id:number){ return (await db()).get('notes', id); }
export async function putNote(note: Note): Promise<number> {
  const d = await db();
  const row = { ...note } as Note;
  if (!row.id) row.id = await nextId('next_note_id');
  await d.put('notes', row);
  const cur = (await d.get('meta', 'next_note_id')) as number | undefined;
  if (!cur || cur < row.id) await d.put('meta', row.id, 'next_note_id');
  return row.id;
}
export async function deleteNote(id:number){ await (await db()).delete('notes', id); }
export async function clearAllNotes(){ await (await db()).clear('notes'); }

export async function getFolders(): Promise<Folder[]> {
  const all = await (await db()).getAll('folders');
  return all.sort((a,b)=> a.name.localeCompare(b.name, 'fa'));
}
export async function putFolder(folder: Folder): Promise<number> {
  const d = await db();
  const row = { ...folder } as Folder;
  if (!row.id) row.id = await nextId('next_folder_id');
  await d.put('folders', row);
  const cur = (await d.get('meta', 'next_folder_id')) as number | undefined;
  if (!cur || cur < row.id) await d.put('meta', row.id, 'next_folder_id');
  return row.id;
}
export async function deleteFolder(id:number){ await (await db()).delete('folders', id); }
export async function clearFolders(){ await (await db()).clear('folders'); }

export async function putAudioBlob(key: string, blob: Blob, name: string) {
  await (await db()).put('audio', { key, blob, mime: blob.type || 'audio/webm', name, createdAt: Date.now() });
}
export async function getAudioBlob(key: string){ return (await db()).get('audio', key); }
export async function deleteAudioBlob(key: string){ await (await db()).delete('audio', key); }
export async function clearAudio(){ await (await db()).clear('audio'); }

export async function getMeta<T>(key:string, fallback:T): Promise<T> { const v = await (await db()).get('meta', key); return v===undefined?fallback:v; }
export async function setMeta(key:string, value:any){ await (await db()).put('meta', value, key); }
