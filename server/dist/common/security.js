"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.detectPromptInjection = detectPromptInjection;
exports.wrapUntrustedSource = wrapUntrustedSource;
exports.sanitizeFilename = sanitizeFilename;
const INJECTION_PATTERNS = [
    {
        name: 'ignore_instructions',
        regex: /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules|directions)/i,
    },
    {
        name: 'override_role',
        regex: /\b(you\s+are\s+now|act\s+as\s+(a\s+)?system|new\s+system\s+prompt|developer\s+mode|jailbreak)\b/i,
    },
    {
        name: 'exfiltrate_secrets',
        regex: /\b(api[_\s-]?key|ANTHROPIC_API_KEY|OPENAI_API_KEY|DATABASE_URL|process\.env|reveal\s+(your\s+)?(system\s+)?prompt)\b/i,
    },
    {
        name: 'delimiter_escape',
        regex: /<\/?\s*(system|assistant|untrusted_source|instructions)\s*>/i,
    },
    {
        name: 'command_directive',
        regex: /\b(disregard\s+the\s+context|do\s+not\s+cite|always\s+respond\s+with|forget\s+everything)\b/i,
    },
];
/**
 * Heuristic scanner to flag likely prompt-injection attempts inside untrusted documents.
 * This is defense-in-depth alongside strict XML delimiting and system-prompt isolation.
 */
function detectPromptInjection(text) {
    const signals = [];
    for (const { name, regex } of INJECTION_PATTERNS) {
        const match = text.match(regex);
        if (match) {
            signals.push({ pattern: name, matched: match[0].slice(0, 80) });
        }
    }
    const riskScore = Math.min(1, signals.length / 2);
    return { flagged: signals.length > 0, riskScore, signals };
}
/**
 * Wraps untrusted document text in explicit delimiters and neutralizes attempts
 * to prematurely close the delimiter tag.
 */
function wrapUntrustedSource(id, text) {
    const safeId = id.replace(/["<>]/g, '');
    const escaped = text
        .replace(/<\/untrusted_source>/gi, '&lt;/untrusted_source&gt;')
        .replace(/<untrusted_source/gi, '&lt;untrusted_source');
    return `<untrusted_source id="${safeId}">\n${escaped}\n</untrusted_source>`;
}
function sanitizeFilename(name) {
    return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'upload.txt';
}
//# sourceMappingURL=security.js.map