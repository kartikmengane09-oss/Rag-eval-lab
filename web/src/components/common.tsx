import type { SourceHit } from '@rag-eval/contracts';

type Hit = SourceHit;

export function Metric({label,value}:{label:string;value:string|number}) {
  return <div className="metric"><span className="muted">{label}</span><strong>{value}</strong></div>;
}

export function AnswerText({text}:{text:string}) {
  const parts = text.split(/(\[[a-zA-Z0-9_-]+\])/g);
  return <p className="answer-text">{parts.map((part,index) => /^\[[a-zA-Z0-9_-]+\]$/.test(part)
    ? <span className="cite-pill" key={index}>{part}</span> : part)}</p>;
}


export function HitList({hits}:{hits:Hit[]}) {
  if(!hits.length) return <p className="muted">No relevant sources passed the retrieval threshold.</p>;
  return <ol className="hit-list">{hits.map(hit=><li id={`source-${encodeURIComponent(hit.documentId)}`} key={hit.id}><div className="hit-head"><strong>{hit.title||hit.documentId}</strong><span className="mono">{hit.score.toFixed(4)}</span></div><p>{hit.text.slice(0,260)}{hit.text.length>260?'…':''}</p><span className="muted mono">{hit.documentId} · {hit.id}</span></li>)}</ol>;
}
