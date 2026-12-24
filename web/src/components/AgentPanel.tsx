import { FormEvent, useState } from 'react';
import type { RetrievalMethod } from '@rag-eval/contracts';
import { request } from '../lib/api';
import { AnswerText } from './common';
interface AnswerResponse { answer:string; stepsUsed:number; latencyMs:number; abstained:boolean; trace:Array<{step:number;tool:string;thought:string;outputSummary:string;latencyMs:number}>; }
const METHODS: RetrievalMethod[] = ['hybrid','reranked','embedding','bm25','trigram'];

export function AgentPanel({onError}:{onError:(s:string)=>void}) {
  const [question,setQuestion]=useState('How can I diagnose Postgres connection pool exhaustion?');
  const [method,setMethod]=useState<RetrievalMethod>('reranked');
  const [result,setResult]=useState<AnswerResponse|null>(null);
  const [busy,setBusy]=useState(false);
  async function run(event:FormEvent){event.preventDefault();onError('');setBusy(true);setResult(null);try{setResult(await request<AnswerResponse>('/api/agent/ask',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({q:question,method})}));}catch(e){onError(e instanceof Error?e.message:'Agent run failed');}finally{setBusy(false);}}
  return <section className="card"><h2>Bounded retrieval agent</h2><p className="muted">Inspect the bounded agent trace: search, model-assisted query refinement, read and finish.</p><form className="query-form" onSubmit={run}><input value={question} onChange={e=>setQuestion(e.target.value)} maxLength={500} required/><select value={method} onChange={e=>setMethod(e.target.value as RetrievalMethod)}>{METHODS.map(m=><option key={m}>{m}</option>)}</select><button className="primary" disabled={busy}>{busy?'Running…':'Run agent'}</button></form>
    {result&&<><div className="stream-box"><div className="stream-meta"><strong>Agent answer</strong><span className="pill">{result.stepsUsed} steps</span><span className="pill">{result.latencyMs} ms</span>{result.abstained&&<span className="pill warn">Abstained</span>}</div><AnswerText text={result.answer}/></div><h3>Execution trace</h3><div className="trace-list">{(result.trace??[]).map(step=><article className={`trace-step tool-${step.tool}`} key={step.step}><div className="trace-head"><strong>Step {step.step}: {step.tool}</strong><span className="mono">{step.latencyMs} ms</span></div><p>{step.thought}</p><p className="muted">{step.outputSummary}</p></article>)}</div></>}
  </section>;
}
