import { useCallback, useEffect, useState } from 'react';
import { request } from './lib/api';
import { AskPanel } from './components/AskPanel';
import { AgentPanel } from './components/AgentPanel';
import { DocumentsPanel } from './components/DocumentsPanel';
import { EvaluationPanel } from './components/EvaluationPanel';

type Tab = 'ask' | 'agent' | 'documents' | 'evaluations';
interface Health { ok:boolean; storage:string; documentCount:number; chunkCount:number; llm:{provider:string;model:string;configured:boolean}; embedding:{provider:string;model:string;dimension:number}; reranker:{provider:string;model:string}; }

export default function App() {
  const [tab,setTab] = useState<Tab>('ask');
  const [health,setHealth] = useState<Health|null>(null);
  const [error,setError] = useState('');
  const refreshHealth = useCallback(async () => {
    try { setHealth(await request<Health>('/api/health')); }
    catch (e) { setHealth(null); setError(e instanceof Error ? e.message : 'API unavailable'); }
  },[]);
  useEffect(() => { void refreshHealth(); },[refreshHealth]);
  const tabs: Array<{id:Tab;label:string}> = [
    {id:'ask',label:'Ask'}, {id:'agent',label:'Agent'},
    {id:'documents',label:'Documents'}, {id:'evaluations',label:'Evaluations'},
  ];
  return <main>
    <header className="app-header">
      <div><h1>RAG Eval Lab</h1><p className="subtitle">Inspect retrieval quality. Compare strategies. Evaluate grounded answers.</p></div>
      <div className="status-bar">
        {health ? <>
          <span className={`pill ${health.storage === 'postgres-pgvector' ? 'ok':'warn'}`}>DB: {health.storage}</span>
          <span className="pill accent">{health.documentCount} docs / {health.chunkCount} chunks</span>
          <span className={`pill ${health.llm.configured?'ok':'warn'}`}>LLM: {health.llm.provider}</span>
          <span className={`pill ${health.embedding.provider === 'local-hashed' ? 'warn' : 'ok'}`}>Embed: {health.embedding.provider}</span>
          <span className="pill">Rerank: {health.reranker.provider}</span>
        </> : <span className="pill danger">API unavailable</span>}
        <button className="secondary" onClick={() => void refreshHealth()}>Refresh</button>
      </div>
    </header>
    <nav className="tabs" role="tablist">
      {tabs.map(item => <button key={item.id} role="tab" aria-selected={tab===item.id} className={`tab-btn ${tab===item.id?'active':''}`} onClick={() => {setTab(item.id);setError('');}}>{item.label}</button>)}
    </nav>
    {error && <div className="alert error" role="alert">{error}</div>}
    {tab==='ask' && <AskPanel onError={setError} />}
    {tab==='agent' && <AgentPanel onError={setError} />}
    {tab==='documents' && <DocumentsPanel onError={setError} onChanged={refreshHealth} />}
    {tab==='evaluations' && <EvaluationPanel onError={setError} />}
    <footer className="muted footer">RAG Eval Lab · Retrieval and generation should be evaluated separately.</footer>
  </main>;
}
