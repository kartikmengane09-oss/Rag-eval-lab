import { FormEvent, useState } from 'react';
import type { RetrievalMethod, SourceHit } from '@rag-eval/contracts';
import { request } from '../lib/api';
import { AnswerText, HitList } from './common';
type Hit = SourceHit;
const METHODS: RetrievalMethod[] = ['hybrid','reranked','embedding','bm25','trigram'];
interface AnswerResponse { q?: string; answer: string; citations?: string[]; answerable?: boolean; reason?: string; reasonCode?: string; gateVersion?: string; signals?: {wordCoverage:number;trigramScore:number;bm25Score:number;topDocumentAgreement:boolean}; stepsUsed?: number; maxSteps?: number; method?: RetrievalMethod; mode?: string; abstained?: boolean; hits?: Hit[]; latencyMs?: number; retrievalLatencyMs?: number; llmLatencyMs?: number; costUsd?: number; injectionWarnings?: Array<{sourceId:string;pattern:string;matched?:string}>; }

export function AskPanel({onError}:{onError:(s:string)=>void}) {
  const [question,setQuestion] = useState('How do I combine BM25 and vector retrieval?');
  const [method,setMethod] = useState<RetrievalMethod>('hybrid');
  const [answer,setAnswer] = useState<AnswerResponse|null>(null);
  const [comparison,setComparison] = useState<Array<{method:RetrievalMethod;hits:Hit[];latencyMs:number;provider:string}>|null>(null);
  const [busy,setBusy] = useState(false);
  const [stream,setStream] = useState('');
  const [streamMeta,setStreamMeta] = useState('');
  const examples = ['How does reciprocal rank fusion work?','How do I prevent prompt injection?','What causes Postgres connection pool exhaustion?','How should I evaluate RAG retrieval quality?'];

  async function ask(event:FormEvent) {
    event.preventDefault(); onError(''); setBusy(true); setAnswer(null); setComparison(null);
    try { setAnswer(await request<AnswerResponse>('/api/ask',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({q:question,method,k:5})})); }
    catch(e) { onError(e instanceof Error?e.message:'Question failed'); }
    finally { setBusy(false); }
  }
  async function compare() {
    onError(''); setBusy(true); setComparison(null);
    try { const result = await request<{results:Array<{method:RetrievalMethod;hits:Hit[];latencyMs:number;provider:string}>}>('/api/compare',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({q:question,k:5})}); setComparison(result.results); }
    catch(e) { onError(e instanceof Error?e.message:'Comparison failed'); }
    finally { setBusy(false); }
  }
  async function streamAnswer() {
    onError(''); setBusy(true); setStream(''); setStreamMeta('Connecting…');
    try {
      const response = await fetch('/api/ask/stream',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({q:question,method,k:5})});
      if (!response.ok || !response.body) throw new Error(`Stream failed (${response.status})`);
      const reader=response.body.getReader(); const decoder=new TextDecoder(); let buffer='';
      while(true) {
        const {value,done}=await reader.read(); if(done) break; buffer+=decoder.decode(value,{stream:true});
        const events=buffer.split('\n\n'); buffer=events.pop()||'';
        for(const event of events) {
          const name=event.match(/^event: (.+)$/m)?.[1]; const data=event.match(/^data: (.+)$/m)?.[1]; if(!data) continue;
          const payload=JSON.parse(data);
          if(name==='token') setStream(current=>current+payload.text);
          if(name==='hits') setStreamMeta(`${payload.hits.length} retrieved sources · ${payload.provider}`);
          if(name==='done') setStreamMeta(`${payload.mode} · ${payload.answerable ? 'evidence found' : 'insufficient evidence'} · ${payload.latencyMs} ms · $${payload.costUsd}`);
          if(name==='error') throw new Error(payload.message);
        }
      }
    } catch(e) { onError(e instanceof Error?e.message:'Streaming failed'); }
    finally { setBusy(false); }
  }

  return <>
    <section className="card">
      <h2>Ask your knowledge base</h2>
      <form className="query-form" onSubmit={ask}>
        <input value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask an engineering question…" maxLength={500} required />
        <select value={method} onChange={e=>setMethod(e.target.value as RetrievalMethod)} aria-label="Answer retriever">
          {METHODS.map(m=><option key={m} value={m}>Answer via: {m}</option>)}
        </select>
        <button className="primary" disabled={busy||!question.trim()}>{busy?'Running…':'Ask'}</button>
      </form>
      <div className="chip-row">{examples.map(q=><button className="chip" key={q} onClick={()=>setQuestion(q)}>{q}</button>)}</div>
      <div className="actions"><button className="secondary" disabled={busy||!question.trim()} onClick={()=>void compare()}>Compare all retrievers</button><button className="secondary" disabled={busy||!question.trim()} onClick={()=>void streamAnswer()}>Stream answer</button></div>
    </section>
    {answer && <section className="stream-box">
      <div className="stream-meta"><strong>Answer</strong><span className="pill">{answer.mode}</span><span className={`pill ${answer.answerable ? 'ok' : 'warn'}`}>{answer.answerable ? 'Evidence found' : 'Insufficient evidence'}</span><span className="pill">{answer.latencyMs} ms</span><span className="pill">${answer.costUsd?.toFixed(6)??'0'}</span>{answer.abstained&&<span className="pill warn">Abstained</span>}</div>
      {!answer.answerable && answer.reason && <p className="muted">{answer.reason} <span className="mono">({answer.reasonCode ?? 'unknown'})</span></p>}
      {answer.citations?.length ? <p className="muted">Cited documents: {answer.citations.map(id=><a className="citation-link" key={id} href={`#source-${encodeURIComponent(id)}`}>{id}</a>)}</p> : null}
      <AnswerText text={answer.answer}/>
      {answer.injectionWarnings && answer.injectionWarnings.length>0 && <div className="alert warn">Prompt injection signals detected in retrieved content: {answer.injectionWarnings.map(w=>`${w.sourceId} (${w.pattern})`).join(', ')}</div>}
      <HitList hits={answer.hits??[]} />
    </section>}
    {stream && <section className="stream-box"><div className="stream-meta"><strong>Streamed answer</strong><span>{streamMeta}</span></div><AnswerText text={stream}/></section>}
    {comparison && <section className="card"><h2>Retrieval comparison</h2><div className="columns-grid">{comparison.map(item=><div className="method-col" key={item.method}><h3>{item.method}<span className="mono">{item.latencyMs} ms</span></h3><p className="muted">{item.provider}</p><HitList hits={item.hits}/></div>)}</div></section>}
  </>;
}
