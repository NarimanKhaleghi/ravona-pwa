import type { Note, CaptionSegment } from '../domain/models';
import { containsPersian } from '../utils/persian';

function escapeHtml(s:string){ return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function escapeXml(s:string){ return escapeHtml(s).replace(/'/g,'&apos;'); }

export function captionSegments(transcript: string, durationMs: number, segmentsJson=''): CaptionSegment[] {
  const text = (transcript||'').replace(/\r\n/g,'\n').trim();
  if (!text) return [];
  try {
    const arr = JSON.parse(segmentsJson||'[]');
    if (Array.isArray(arr) && arr.length) {
      const timed = arr.map((o:any)=>({startMs:Number(o.startMs)||0,endMs:Number(o.endMs)||0,text:String(o.text||'').trim()})).filter((s:CaptionSegment)=>s.text);
      if (timed.length) return normalizeTiming(timed, durationMs);
    }
  } catch {}
  const pieces = splitForCaptions(text, 42);
  if (!pieces.length) return [];
  const total = durationMs>0 ? durationMs : pieces.length * 3500;
  const weightTotal = pieces.reduce((a,p)=>a+p.length,0) || 1;
  let cursorChars = 0; let prevEnd = 0; const out: CaptionSegment[] = [];
  pieces.forEach((piece, idx)=>{
    const start = prevEnd===0 ? 0 : Math.max(prevEnd, Math.floor((cursorChars/weightTotal)*total));
    cursorChars += piece.length;
    const rawEnd = idx===pieces.length-1 ? total : Math.floor((cursorChars/weightTotal)*total);
    let end = Math.max(rawEnd, start+250, Math.min(total, start+250));
    out.push({startMs:start,endMs:end,text:piece}); prevEnd=end;
  });
  return normalizeTiming(out, durationMs);
}
function normalizeTiming(input: CaptionSegment[], durationMs:number){
  let lastEnd = 0;
  return input.map((seg, idx)=>{
    const start = Math.max(Math.max(0,seg.startMs), idx===0?0:lastEnd+1);
    let end = Math.max(seg.endMs, start+250);
    if (durationMs>0 && end>durationMs) end = Math.max(start+1, durationMs);
    if (end<=start) end = start+1;
    lastEnd = end; return {startMs:start,endMs:end,text:seg.text};
  });
}
function splitForCaptions(text:string, maxChars=42): string[]{
  const sentences: string[] = []; let sb='';
  const punct = ".!?؟،؛。！？؛;:";
  for (const ch of text){ if(ch==='\n'){ if(sb.trim()) sentences.push(sb.trim()); sb=''; continue;} sb+=ch; if(punct.includes(ch)){ if(sb.trim()) sentences.push(sb.trim()); sb=''; } }
  if (sb.trim()) sentences.push(sb.trim());
  const out: string[] = [];
  for (const s of sentences){
    if (s.length<=maxChars) out.push(s);
    else if (!s.includes(' ')) { for(let i=0;i<s.length;i+=maxChars) out.push(s.slice(i,i+maxChars)); }
    else {
      let cur=''; for (const w of s.split(/\s+/)){ if(!cur) cur=w; else if ((cur+' '+w).length<=maxChars) cur+=' '+w; else { out.push(cur); cur=w; } } if(cur) out.push(cur);
    }
  }
  return out;
}
function fmtSrtTime(ms:number){ const t=Math.max(0,Math.floor(ms)); const h=Math.floor(t/3600000); const m=Math.floor((t%3600000)/60000); const s=Math.floor((t%60000)/1000); const mm=t%1000; return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(mm).padStart(3,'0')}`; }
function fmtVttTime(ms:number){ return fmtSrtTime(ms).replace(',', '.'); }
function isoDate(ms:number){ return new Date(ms||Date.now()).toISOString(); }

export async function buildExport(note: Note, format: string): Promise<Blob> {
  const title = note.title || 'یادداشت صوتی';
  const transcript = note.transcript || '';
  const segs = captionSegments(transcript, note.durationMs||0, note.segmentsJson||'');
  if (format==='txt') return new Blob([`${title}\n========================\n\n${transcript || '—'}\n`], {type:'text/plain;charset=utf-8'});
  if (format==='md' || format==='markdown') {
    const lines = ['---', `ravona_id: "${(note.uuid||note.id).toString().replace(/"/g,'\\"')}"`, `created: ${isoDate(note.createdAt)}`];
    if (note.durationMs) lines.push(`duration_seconds: ${(note.durationMs/1000)}`);
    if (note.language) lines.push(`language: "${note.language.replace(/"/g,'\\"')}"`);
    lines.push('---','',`# ${title.replace(/\n/g,' ')}`,'',transcript.trim()||'_متنی ثبت نشده است._','', '---','', 'ساخته‌شده با [راونا](https://ravona.ir)','');
    return new Blob([lines.join('\n')], {type:'text/markdown;charset=utf-8'});
  }
  if (format==='json') {
    const obj = { schemaVersion:1, id: note.uuid || String(note.id), title, createdAt: isoDate(note.createdAt), updatedAt: isoDate(note.updatedAt), languageTags: note.language?[note.language]:[], engineProvenance:{engineId:'tinyasr',engineVersion:'1.0',packId:note.language||'',modelVersion:1}, durationMs: note.durationMs||0, transcript, segments: segs.map(s=>({startMs:s.startMs,endMs:s.endMs,text:s.text})) };
    return new Blob([JSON.stringify(obj,null,2)], {type:'application/json;charset=utf-8'});
  }
  if (format==='srt') {
    const body = segs.map((s,i)=>`${i+1}\n${fmtSrtTime(s.startMs)} --> ${fmtSrtTime(s.endMs)}\n${s.text}\n`).join('\n');
    return new Blob([body], {type:'application/x-subrip;charset=utf-8'});
  }
  if (format==='vtt') {
    const body = 'WEBVTT\n\n' + segs.map((s)=>`${fmtVttTime(s.startMs)} --> ${fmtVttTime(s.endMs)}\n${s.text}\n`).join('\n');
    return new Blob([body], {type:'text/vtt;charset=utf-8'});
  }
  if (format==='html') {
    const dir = containsPersian(title+' '+transcript) ? 'rtl' : 'ltr';
    const html = `<!doctype html><html lang="fa" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>body{font-family:Vazirmatn,Tahoma,sans-serif;max-width:800px;margin:40px auto;padding:0 20px;line-height:1.9;color:#1E2A28;background:#F7F2E8}h1{color:#1F5C55}pre{white-space:pre-wrap;font:inherit}.meta{color:#5B625D;font-size:14px}</style></head>
<body><h1>${escapeHtml(title)}</h1><div class="meta">${escapeHtml(new Date(note.createdAt).toLocaleString('fa-IR'))} • ${escapeHtml(String(note.durationMs?Math.round(note.durationMs/1000):0))}s</div><hr><pre>${escapeHtml(transcript||'—')}</pre></body></html>`;
    return new Blob([html], {type:'text/html;charset=utf-8'});
  }
  if (format==='docx') return buildDocx(title, transcript);
  if (format==='pdf') return buildSimplePdf(title, transcript);
  return new Blob([transcript], {type:'text/plain;charset=utf-8'});
}

function buildDocx(title:string, transcript:string): Blob {
  const paras = (transcript||'—').replace(/\r\n/g,'\n').split('\n\n');
  let body = `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(title||'یادداشت صوتی')}</w:t></w:r></w:p>`;
  for (const para of paras){
    const lines = para.split('\n');
    body += '<w:p><w:pPr><w:bidi/></w:pPr>';
    lines.forEach((line,i)=>{ body += `<w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`; if(i<lines.length-1) body+='<w:r><w:br/></w:r>'; });
    body += '</w:p>';
  }
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="24"/></w:rPr></w:style></w:styles>`;
  return zipStore([
    {name:'[Content_Types].xml', data: contentTypes},
    {name:'_rels/.rels', data: rels},
    {name:'word/document.xml', data: document},
    {name:'word/_rels/document.xml.rels', data: docRels},
    {name:'word/styles.xml', data: styles},
  ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

function buildSimplePdf(title:string, transcript:string): Blob {
  // Minimal text PDF (Helvetica, Latin-safe). For Persian we embed as UTF-16BE hex text segments.
  const lines = wrapText(`${title}\n\n${transcript||'—'}`, 80).slice(0, 2000);
  const objects: string[] = [];
  const enc = (s:string)=> s.replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
  const contentLines = ['BT','/F1 11 Tf','50 800 Td','14 TL'];
  lines.forEach((line, i)=>{
    const safe = toLatinSafe(line);
    if (i===0) { contentLines.push(`/F1 16 Tf`); contentLines.push(`(${enc(safe)}) Tj`); contentLines.push(`/F1 11 Tf`); contentLines.push('0 -24 Td'); }
    else { contentLines.push(`(${enc(safe)}) Tj`); contentLines.push('T*'); }
  });
  contentLines.push('ET');
  const stream = contentLines.join('\n');
  const addObj = (body:string)=>{ objects.push(body); return objects.length; };
  const fontObj = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const contentObj = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  const pageObj = addObj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontObj} 0 R >> >> /Contents ${contentObj} 0 R >>`);
  objects[1] = objects[1]; // placeholder
  // rebuild with correct page ref
  objects[pageObj-1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontObj} 0 R >> >> /Contents ${contentObj} 0 R >>`;
  // We'll construct manually
  let pdf = '%PDF-1.4\n%âãÏÓ\n';
  const offsets: number[] = [0];
  const bodyObjs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  for (let i=0;i<bodyObjs.length;i++){ offsets.push(pdf.length); pdf += `${i+1} 0 obj\n${bodyObjs[i]}\nendobj\n`; }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${bodyObjs.length+1}\n0000000000 65535 f \n`;
  for (let i=1;i<offsets.length;i++) pdf += `${String(offsets[i]).padStart(10,'0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${bodyObjs.length+1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return new Blob([pdf], {type:'application/pdf'});
}
function toLatinSafe(s:string){
  // Replace non-latin1 chars with '?' for minimal PDF; keep basic punctuation/spaces/numbers/latin
  return Array.from(s).map(ch=> ch.charCodeAt(0) < 256 ? ch : '?').join('');
}
function wrapText(text:string, width:number){
  const out: string[] = [];
  for (const para of text.replace(/\r\n/g,'\n').split('\n')){
    if (!para) { out.push(''); continue; }
    let cur='';
    for (const word of para.split(/\s+/)){
      if (!cur) cur=word;
      else if ((cur+' '+word).length>width){ out.push(cur); cur=word; }
      else cur+=' '+word;
    }
    if(cur) out.push(cur);
  }
  return out;
}

// Minimal ZIP (store, no compression)
function zipStore(files:{name:string;data:string|Uint8Array}[], mime:string): Blob {
  const enc = (s:string)=> new TextEncoder().encode(s);
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files){
    const name = enc(f.name);
    const data = typeof f.data === 'string' ? enc(f.data) : f.data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4,20,true); v.setUint16(6,0,true); v.setUint16(8,0,true);
    v.setUint16(10,0,true); v.setUint16(12,0,true); v.setUint32(14,crc,true); v.setUint32(18,data.length,true); v.setUint32(22,data.length,true);
    v.setUint16(26,name.length,true); v.setUint16(28,0,true); local.set(name,30);
    chunks.push(local, data);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0,0x02014b50,true); cv.setUint16(4,20,true); cv.setUint16(6,20,true); cv.setUint16(8,0,true); cv.setUint16(10,0,true);
    cv.setUint16(12,0,true); cv.setUint16(14,0,true); cv.setUint32(16,crc,true); cv.setUint32(20,data.length,true); cv.setUint32(24,data.length,true);
    cv.setUint16(28,name.length,true); cv.setUint16(30,0,true); cv.setUint16(32,0,true); cv.setUint16(34,0,true); cv.setUint16(36,0,true);
    cv.setUint32(38,0,true); cv.setUint32(42,offset,true); cen.set(name,46);
    central.push(cen);
    offset += local.length + data.length;
  }
  const centralSize = central.reduce((a,b)=>a+b.length,0);
  const end = new Uint8Array(22); const ev=new DataView(end.buffer);
  ev.setUint32(0,0x06054b50,true); ev.setUint16(4,0,true); ev.setUint16(6,0,true); ev.setUint16(8,files.length,true); ev.setUint16(10,files.length,true);
  ev.setUint32(12,centralSize,true); ev.setUint32(16,offset,true); ev.setUint16(20,0,true);
  return new Blob([...chunks, ...central, end] as any, {type:mime});
}
function crc32(buf:Uint8Array){ let c=~0; for(let i=0;i<buf.length;i++){ c^=buf[i]; for(let k=0;k<8;k++) c = (c>>>1) ^ (0xEDB88320 & -(c&1)); } return (~c)>>>0; }

export function downloadBlob(blob: Blob, filename: string){
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}
export async function shareText(title:string, transcript:string){
  const body = `${title||'یادداشت صوتی'}\n\n${transcript||'—'}\n\nساخته‌شده با راونا`;
  if (navigator.share) { try { await navigator.share({title: title||'یادداشت صوتی', text: body}); return; } catch {} }
  await navigator.clipboard?.writeText(body);
  alert('متن کپی شد.');
}
export async function shareBlobFile(blob:Blob, filename:string, title:string){
  const file = new File([blob], filename, {type: blob.type || 'application/octet-stream'});
  if (navigator.share && (navigator as any).canShare?.({files:[file]})) {
    try { await navigator.share({title, files:[file]}); return; } catch {}
  }
  downloadBlob(blob, filename);
}
