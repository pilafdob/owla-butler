import {rm} from 'node:fs/promises';

/**
 * Removes a test's temporary folder, waiting out Windows handle locks.
 *
 * On Windows a fake CLI started through a .cmd shim runs as a grandchild of cmd.exe. The bridge's exit promise
 * settles when cmd.exe exits, and the grandchild can still hold its working folder for a moment after that, so
 * the first rmdir fails with EBUSY. rmSync does not retry in that case: its maxRetries applies only to the top-level
 * folder, and an EBUSY from a subfolder is thrown at once. The promise form retries the whole tree with a linear
 * backoff (100 ms, 200 ms, ... about 21 s in total here) before it gives up.
 */
export function removeTempFolder(path:string):Promise<void>{
 return rm(path,{recursive:true,force:true,maxRetries:20,retryDelay:100});
}
