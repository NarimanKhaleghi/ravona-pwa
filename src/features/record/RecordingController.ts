import { IDLE_RECORDING, RecordingPhase, type RecordingUiState, makeUuid } from '../../domain/models';
import { insertNote } from '../../data/repo';
import * as db from '../../data/db';
import { getSettings } from '../../data/settings';
import { suggestTitle } from '../../utils/persian';

type Setter = (s: RecordingUiState) => void;

export class RecordingController {
  private set: Setter;
  private state: RecordingUiState = { ...IDLE_RECORDING };
  private media: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private audioCtx: AudioContext | null = null;
  private raf = 0;
  private timer: any = null;
  private startedAt = 0;
  private elapsedBeforePause = 0;
  private noteId: number | null = null;
  private recognition: any = null;
  private committed = '';
  private partial = '';
  private mime = 'audio/webm';
  private systemStream: MediaStream | null = null;

  constructor(set: Setter){ this.set = set; }

  private emit(patch: Partial<RecordingUiState>) { this.state = { ...this.state, ...patch }; this.set(this.state); }
  getState(){ return this.state; }

  async start(){
    if (this.state.phase===RecordingPhase.RECORDING||this.state.phase===RecordingPhase.PAUSED||this.state.phase===RecordingPhase.STARTING||this.state.phase===RecordingPhase.FINISHING) return;
    this.emit({ ...IDLE_RECORDING, phase: RecordingPhase.STARTING });
    try {
      const settings = getSettings();
      const constraints: any = { audio: settings.inputDeviceId ? { deviceId: { exact: settings.inputDeviceId } } : true };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.stream = stream;
      this.mime = pickMime();
      this.chunks = [];
      const mr = new MediaRecorder(stream, this.mime ? { mimeType: this.mime } : undefined);
      this.media = mr;
      mr.ondataavailable = (e)=>{ if(e.data && e.data.size>0) this.chunks.push(e.data); };
      mr.onstop = ()=>{ /* handled in stop */ };

      // analyser
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.audioCtx = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser(); an.fftSize = 256; src.connect(an); this.analyser = an;

      // create note row
      const now = Date.now();
      const lang = settings.autoLanguageId ? '' : (settings.appLanguage || 'fa');
      const noteId = await insertNote({
        title:'', transcript:'', originalTranscript:'', durationMs:0, audioPath:null,
        notebook:'daily', favorite:false, archived:false, createdAt:now, updatedAt:now,
        status:'recording', source:'mic', uuid: makeUuid(), folderId:null, colorTag:0, deletedAt:0,
        language: lang, segmentsJson:'[]'
      });
      this.noteId = noteId;
      this.committed = ''; this.partial = '';
      this.elapsedBeforePause = 0; this.startedAt = Date.now();

      mr.start(250);
      this.startSpeech(settings.autoLanguageId ? (navigator.language||'fa') : (settings.appLanguage||'fa'));
      this.emit({ phase: RecordingPhase.RECORDING, noteId, elapsedMs:0, committed:'', partial:'', levels:[], error:null, language: lang });
      this.tick();
      this.levelLoop();
    } catch (e:any) {
      this.cleanup();
      this.emit({ ...IDLE_RECORDING, phase: RecordingPhase.ERROR, error: e?.message || String(e) });
    }
  }

  private startSpeech(lang: string){
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    try {
      const r = new SR();
      r.continuous = true; r.interimResults = true; r.lang = bcp47(lang);
      r.onresult = (ev:any)=>{
        let interim = ''; let finalText = this.committed;
        for (let i=ev.resultIndex; i<ev.results.length; i++){
          const res = ev.results[i];
          const txt = res[0]?.transcript || '';
          if (res.isFinal) { finalText = (finalText + ' ' + txt).trim(); }
          else { interim += txt; }
        }
        this.committed = finalText;
        this.partial = interim.trim();
        this.emit({ committed: this.committed, partial: this.partial });
        // checkpoint transcript (lightweight)
        if (this.noteId) { const id=this.noteId; db.getNote(id).then(cur=>{ if(cur) db.putNote({...cur, transcript:(this.committed + (this.partial?(' '+this.partial):'')).trim(), updatedAt:Date.now()}); }).catch(()=>{}); }
      };
      r.onerror = ()=>{};
      r.onend = ()=>{ if (this.state.phase===RecordingPhase.RECORDING && this.recognition) { try{ this.recognition.start(); }catch{} } };
      this.recognition = r;
      r.start();
    } catch {}
  }

  pause(){
    if (this.state.phase !== RecordingPhase.RECORDING) return;
    this.elapsedBeforePause = this.currentElapsed();
    try { this.media?.pause(); } catch {}
    try { this.recognition?.stop(); } catch {}
    this.emit({ phase: RecordingPhase.PAUSED, elapsedMs: this.elapsedBeforePause });
  }
  resume(){
    if (this.state.phase !== RecordingPhase.PAUSED) return;
    this.startedAt = Date.now();
    try { this.media?.resume(); } catch {}
    this.startSpeech(getSettings().appLanguage || 'fa');
    this.emit({ phase: RecordingPhase.RECORDING });
    this.tick();
  }
  async stop(){
    if (this.state.phase!==RecordingPhase.RECORDING && this.state.phase!==RecordingPhase.PAUSED) return;
    const elapsed = this.currentElapsed();
    this.emit({ phase: RecordingPhase.FINISHING, elapsedMs: elapsed });
    try { this.recognition && (this.recognition.onend = null); } catch {}
    try { this.recognition?.stop(); } catch {}
    this.recognition = null;
    const blob: Blob = await new Promise((resolve)=>{
      const mr = this.media!;
      mr.onstop = ()=> resolve(new Blob(this.chunks, { type: this.mime || 'audio/webm' }));
      try { mr.stop(); } catch { resolve(new Blob(this.chunks, { type: this.mime || 'audio/webm' })); }
    });
    const transcript = (this.committed + (this.partial ? ' ' + this.partial : '')).trim();
    const title = suggestTitle(transcript);
    const noteId = this.noteId!;
    let audioKey: string | null = null;
    const settings = getSettings();
    if (settings.saveAudio && blob.size>0) {
      audioKey = `audio_${noteId}_${Date.now()}`;
      await db.putAudioBlob(audioKey, blob, `ravona-${noteId}.webm`);
    }
    const existing = await db.getNote(noteId);
    if (existing) {
      await db.putNote({ ...existing, title, transcript, originalTranscript: transcript, durationMs: elapsed, audioPath: audioKey, status:'saved', updatedAt: Date.now(), language: existing.language || settings.appLanguage });
      const {refresh} = await import('../../data/repo'); await refresh();
    }
    const completed = noteId;
    this.cleanup();
    this.emit({ ...IDLE_RECORDING, completedNoteId: completed });
  }
  async cancel(){
    if (this.state.phase!==RecordingPhase.RECORDING && this.state.phase!==RecordingPhase.PAUSED && this.state.phase!==RecordingPhase.STARTING) return;
    const id = this.noteId;
    try { this.recognition && (this.recognition.onend = null); this.recognition?.stop(); } catch {}
    try { if(this.media && this.media.state!=='inactive') this.media.stop(); } catch {}
    this.cleanup();
    if (id) { await db.deleteNote(id); await refreshRepo(); }
    this.emit({ ...IDLE_RECORDING });
  }

  consumeCompleted(){ this.emit({ completedNoteId: null }); }

  async startSystemAudio(){
    try {
      const s = await (navigator.mediaDevices as any).getDisplayMedia({ audio:true, video:true });
      // we only want audio; stop video tracks
      s.getVideoTracks().forEach((t:MediaStreamTrack)=>t.stop());
      this.systemStream = s;
      this.emit({ systemAudioActive: true });
      // Note: mixing into recorder is non-trivial; we mark state and keep best-effort.
    } catch (e:any) {
      this.emit({ error: e?.message || 'ضبط صدای سیستم در این مرورگر پشتیبانی نمی‌شود.' });
    }
  }
  stopSystemAudio(){
    try { this.systemStream?.getTracks().forEach(t=>t.stop()); } catch {}
    this.systemStream = null;
    this.emit({ systemAudioActive: false });
  }

  private currentElapsed(){ if (this.state.phase===RecordingPhase.RECORDING) return this.elapsedBeforePause + (Date.now()-this.startedAt); return this.elapsedBeforePause; }
  private tick(){ clearInterval(this.timer); this.timer = setInterval(()=>{ if(this.state.phase===RecordingPhase.RECORDING) this.emit({ elapsedMs: this.currentElapsed() }); }, 250); }
  private levelLoop(){
    const an = this.analyser; if(!an) return;
    const buf = new Uint8Array(an.frequencyBinCount);
    const draw = ()=>{
      if (this.state.phase!==RecordingPhase.RECORDING && this.state.phase!==RecordingPhase.PAUSED) return;
      an.getByteTimeDomainData(buf);
      let sum=0; for(let i=0;i<buf.length;i++){ const v=(buf[i]-128)/128; sum+=v*v; }
      const rms = Math.sqrt(sum/buf.length);
      const level = Math.min(1, rms*4);
      const levels = [...this.state.levels, level].slice(-48);
      this.emit({ level, levels });
      this.raf = requestAnimationFrame(draw);
    };
    this.raf = requestAnimationFrame(draw);
  }
  private cleanup(){
    clearInterval(this.timer); this.timer=null;
    cancelAnimationFrame(this.raf); this.raf=0;
    try{ this.stream?.getTracks().forEach(t=>t.stop()); }catch{}
    try{ this.systemStream?.getTracks().forEach(t=>t.stop()); }catch{}
    try{ this.audioCtx?.close(); }catch{}
    this.stream=null; this.media=null; this.analyser=null; this.audioCtx=null; this.systemStream=null;
    this.chunks=[]; this.noteId=null; this.startedAt=0; this.elapsedBeforePause=0;
  }
}

function pickMime(){
  const cands = ['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'];
  for(const c of cands){ if((window as any).MediaRecorder?.isTypeSupported?.(c)) return c; }
  return '';
}
function bcp47(lang:string){
  const map: Record<string,string> = {fa:'fa-IR', en:'en-US', ar:'ar-SA', tr:'tr-TR', de:'de-DE', fr:'fr-FR', es:'es-ES', ru:'ru-RU', ja:'ja-JP', ko:'ko-KR', zh:'zh-CN', hi:'hi-IN', ur:'ur-PK', ku:'ku'};
  if (lang.includes('-')) return lang;
  return map[lang] || lang || 'fa-IR';
}
async function refreshRepo(){ const {refresh} = await import('../../data/repo'); await refresh(); }
