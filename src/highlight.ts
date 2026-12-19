import type {DistilledPrediction,DistilledRouterContext} from './distilled-router';

/**
 * Marking wording in verb form. Participles and nouns ("die markierten Stellen",
 * "a yellow highlight", "what did I highlight") talk about marks that exist already.
 */
export const HIGHLIGHT=/(?<!\b(?:an?|the|this|that|each|every|any|my|your|first|last|next|yellow|green|red|blue|pink|orange|purple|i|don't|not)\s)\bhighlight\b|\bemphasi[sz]e\b|\bemphasi[sz]ing\b|\bmarkier(?:e|en)?\b|\bhervorheb(?:en|e)\b|\bhervorgehoben werden\b|\bhebe?\b.*\bhervor\b|\bmark\s+(?:the\s+)?(?:important|key|most important)/i;
/** A request that opens like this wants an answer or new writing, not marks in the note. */
const OTHER_WORK=/^\s*(?:please\s+|bitte\s+)?(?:compare|contrast|explain|summari[sz]e|write|draft|list|show|tell|vergleich|erklär|erläuter|fasse?\b|schreib|verfass|liste\b|zeig|nenn)/i;
/** Polite requests are questions only in form. */
const POLITE=/^\s*(?:please\s+|bitte\s+)?(?:can|could|would|will|kannst|könntest|würdest|magst)\b/i;
const QUESTION=/^\s*(?:what|which|how|why|where|when|who|is|are|was|were|does|do|did|has|have|should|wie|was|warum|wieso|wo|wann|wer|welche\p{L}*|ist|sind|hat|habe|soll)\b/iu;

/** What gets highlighted inside a note. "Compare A and B and highlight the differences" names none of these: it asks for new writing. */
const NOTE_TEXT=/==|\b(?:words?|terms?|phrases?|structures?|rules?|concepts?|definitions?|keywords?|passages?|sentences?|formulas?|text|note|table|important)\b|wichtig|wört|\bwort|begriff|stellen|regel|struktur|definition|formel|tabelle|\bnotiz|\bsätze/i;

export function highlightTask(prompt:string,context?:DistilledRouterContext):Omit<DistilledPrediction,'confidence'>|null{
 if(!(HIGHLIGHT.test(prompt)&&NOTE_TEXT.test(prompt))&&!/änder\p{L}*\s+(?:das\s+)?im Text/iu.test(prompt))return null;
 if(OTHER_WORK.test(prompt))return null;
 if(!POLITE.test(prompt)&&QUESTION.test(prompt)){
  // "What does highlight mean?" needs no vault; every other question goes to the ordinary classifier.
  return /\bmean\b|bedeutet|heißt|^\s*(?:how\s+(?:do|can|to)|wie\s+(?:markier|heb|kann))/i.test(prompt)&&!/\b(?:my|this|attached|mein\p{L}*|diese\p{L}*)\b/iu.test(prompt)?{kind:'lookup',difficulty:1,tools:false,writes:false,effort:'low'}:null;
 }
 if(!context?.activeNote&&!context?.selections&&!context?.attachedNotes&&!context?.attachments?.some(a=>a.kind==='note')&&!/\b(?:note|text|notiz)\b/i.test(prompt))return null;
 return {kind:'edit',difficulty:2,tools:true,writes:true,effort:'medium'};
}
