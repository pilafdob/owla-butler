export type ChatRoleMessage={role:'user'|'assistant'};

/** A stable, second-level label for the working state of a streamed reply. */
export function formatElapsedLabel(elapsedMs:number,hasText:boolean):string{
 const seconds=Number.isFinite(elapsedMs)?Math.max(0,Math.floor(elapsedMs/1000)):0;
 return (hasText?'Writing':'Thinking')+' · '+seconds+' s';
}

/** Whether the feed is close enough to its latest message to follow a stream. */
export function isNearBottom(scrollTop:number,scrollHeight:number,clientHeight:number,threshold=120):boolean{
 return scrollHeight-clientHeight-scrollTop<=Math.max(0,threshold);
}

/** Drop the edited user message and every later turn, leaving earlier history intact. */
export function truncateHistoryForEdit<T>(history:readonly T[],userIndex:number):T[]{
 if(!Number.isInteger(userIndex)||userIndex<0||userIndex>=history.length)return [...history];
 return history.slice(0,userIndex);
}

/** Drop the previous user message, its assistant reply and every later turn. */
export function truncateHistoryForRetry<T extends ChatRoleMessage>(history:readonly T[],assistantIndex:number):T[]{
 if(!Number.isInteger(assistantIndex)||assistantIndex<0||assistantIndex>=history.length||history[assistantIndex].role!=='assistant')return [...history];
 for(let index=assistantIndex-1;index>=0;index--)if(history[index].role==='user')return history.slice(0,index);
 return [...history];
}
