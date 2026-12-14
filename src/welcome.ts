// Only the release line matters. Validate the rest before ignoring it.
function releaseLine(version:string){
 const match=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([a-zA-Z0-9.-]+))?(?:\+([a-zA-Z0-9.-]+))?$/.exec(version);
 if(!match)return null;
 const [,major,minor,pre,build]=match;
 if(pre?.split('.').some(id=>!id||/^0\d+$/.test(id))||build?.split('.').includes(''))return null;
 return {major:BigInt(major),minor:BigInt(minor)};
}

export function shouldShowWelcome(previousVersion:string,currentVersion:string,freshInstall:boolean,showOnUpdate:boolean):boolean{
 if(freshInstall)return true;
 const current=releaseLine(currentVersion);
 if(!showOnUpdate||!current)return false;
 // Settings from before the welcome dialog have no version marker.
 if(previousVersion==='')return true;
 const previous=releaseLine(previousVersion);
 return !!previous&&(current.major>previous.major||
  (current.major===previous.major&&current.minor>previous.minor));
}
