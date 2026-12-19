import type {DistilledPrediction,DistilledRouterContext} from './distilled-router';

export const HIGHLIGHT=/\bhighlight\b|emphasi[sz](?:e|ing)|markier|hervorheb|hervorgehoben|\bhebe?\b.*\bhervor\b|\bmark\s+(?:the\s+)?(?:important|key|most important)/i;

/** What gets highlighted inside a note. "Compare A and B and highlight the differences" names none of these: it asks for new writing. */
const NOTE_TEXT=/==|\b(?:words?|terms?|phrases?|structures?|rules?|concepts?|definitions?|keywords?|passages?|sentences?|formulas?|text|note|table|important)\b|wichtig|wört|\bwort|begriff|stellen|regel|struktur|definition|formel|tabelle|\bnotiz|\bsätze/i;

export function highlightTask(prompt:string,context?:DistilledRouterContext):Omit<DistilledPrediction,'confidence'>|null{
 if(!(HIGHLIGHT.test(prompt)&&NOTE_TEXT.test(prompt))&&!/änder\p{L}*\s+(?:das\s+)?im Text/iu.test(prompt))return null;
 if(/^\s*(?:what|how|why|where|when|who|wie|was|warum|wo|wann|wer)\b/i.test(prompt))return {kind:'lookup',difficulty:1,tools:false,writes:false,effort:'low'};
 if(!context?.activeNote&&!context?.selections&&!context?.attachedNotes&&!context?.attachments?.some(a=>a.kind==='note')&&!/\b(?:note|text|notiz)\b/i.test(prompt))return null;
 return {kind:'edit',difficulty:2,tools:true,writes:true,effort:'medium'};
}
