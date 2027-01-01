export type NoteStatus = 'recording' | 'saved';
export type NoteSource = 'mic' | 'import';

export interface Note {
  id: number;
  title: string;
  transcript: string;
  originalTranscript: string;
  durationMs: number;
  audioPath: string | null; // blob key in IndexedDB
  notebook: string;
  favorite: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  status: NoteStatus;
  source: NoteSource;
  uuid: string;
  folderId: number | null;
  colorTag: number;
  deletedAt: number;
  language: string;
  segmentsJson: string;
}

export interface Folder {
  id: number;
  name: string;
  parentId: number | null;
  colorTag: number;
  createdAt: number;
}

export type ThemeMode = 'system' | 'light' | 'dark' | 'amoled';

export interface AppSettings {
  onboardingDone: boolean;
  themeMode: ThemeMode;
  lowCpu: boolean;
  saveAudio: boolean;
  largeText: boolean;
  textScale: number;
  appLanguage: string;
  languageSelected: boolean;
  uiLanguage: string;
  compressAudio: boolean;
  inputDeviceId: string;
  appLockEnabled: boolean;
  appLockBiometric: boolean;
  appLockTimeoutSeconds: number;
  appLockType: 'pin' | 'password' | 'pattern';
  autoLanguageId: boolean;
  contextTitle: string;
  contextDescription: string;
  contextCaption: string;
  contextScore: number;
  trashRetentionDays: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  onboardingDone: false, themeMode: 'system', lowCpu: false, saveAudio: true, largeText: false,
  textScale: 1.0, appLanguage: 'fa', languageSelected: false, uiLanguage: 'system', compressAudio: true,
  inputDeviceId: '', appLockEnabled: false, appLockBiometric: false, appLockTimeoutSeconds: 0,
  appLockType: 'pin', autoLanguageId: false, contextTitle: '', contextDescription: '', contextCaption: '',
  contextScore: 1.5, trashRetentionDays: 30,
};

export function makeUuid(){ return (globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(16).slice(2)}`); }
export function isTrashed(n: Note){ return (n.deletedAt||0) > 0; }
export interface CaptionSegment { startMs: number; endMs: number; text: string; }
export const RecordingPhase = { IDLE:'IDLE', STARTING:'STARTING', RECORDING:'RECORDING', PAUSED:'PAUSED', FINISHING:'FINISHING', ERROR:'ERROR' } as const;
export type RecordingPhase = typeof RecordingPhase[keyof typeof RecordingPhase];
export interface RecordingUiState { phase: RecordingPhase; noteId: number|null; completedNoteId: number|null; elapsedMs:number; committed:string; partial:string; level:number; levels:number[]; error:string|null; systemAudioActive:boolean; language:string; }
export const IDLE_RECORDING: RecordingUiState = { phase: RecordingPhase.IDLE, noteId:null, completedNoteId:null, elapsedMs:0, committed:'', partial:'', level:0, levels:[], error:null, systemAudioActive:false, language:'' };
