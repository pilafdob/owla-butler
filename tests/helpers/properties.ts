// Generated-data rules with fast-check. The seed is fixed, so every run and every machine checks the same data and a
// failure is a real one. To look further, change SEED or `runs` locally.
import {test} from 'node:test';
import * as fc from 'fast-check';

const SEED=20261224;
/** Enough for rules that only compute; rules that write to disk use DISK_RUNS. */
const RUNS=300;
export const DISK_RUNS=60;

/**
 * Registers a test that checks a rule on generated data. fast-check 5 reports a failure through a promise, also for
 * rules that are not async: without await the test would pass and lose the failure. Use this instead of fc.assert.
 */
export function rule<T>(name:string,property:fc.Property<T>,{runs=RUNS,then}:{runs?:number;then?:()=>void}={}){
 test(name,async()=>{await fc.assert(property,{seed:SEED,numRuns:runs});then?.();});
}
