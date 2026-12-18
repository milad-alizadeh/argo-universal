import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { environment, composite, closeCompositor, screen } from "../ios.mts";
import { Lines } from "../lines.mts";
import { centre, pick, type Control, type Pair } from "../protocol.mts";

type Field = { keyboard:number; focused:boolean; length:number; matches:boolean; selection:number[]; box:Control["box"]; kind:string };
const root=resolve(".local/ios-input");
const app=resolve(".local/ios-app/App.app/Argo");
const port=Number(process.argv[2]);
if (!Number.isInteger(port) || port<1024 || port>65535) throw Error("Expected Metro Run port");
if(createHash("sha256").update(readFileSync(app)).digest("hex")!=="417aca618f9e807114ee15e29b441a0a01c3daaba1aa4a11924f321d72b5082c") throw Error("Unverified client");
const home=mkdtempSync(join(root,"trial-"));
console.log(home);
const env={...environment(home),DYLD_INSERT_LIBRARIES:join(root,"libInput.dylib"),PHONE_LINK:"exp+argo://expo-development-client/?url="+encodeURIComponent("http://localhost:"+port)};
const start=performance.now();
const host=new Lines(app,[],{env,cwd:home,log:join(home,"app.log")});
const deadline=setTimeout(()=>host.process.kill("SIGTERM"),120000);
async function ask(order: Record<string,unknown>){
  const reply=await host.ask(order);
  if(reply.error) throw Error(String(reply.error));
  return reply;
}
async function controls(){return (await ask({controls:true})).controls as Control[]}
async function fields(expected=""){return (await ask({editor:{expected}})).fields as Field[]}
async function wait<T>(name:string,read:()=>Promise<T|undefined>,ms=5000):Promise<T>{
  const end=performance.now()+ms;
  for(;;){
    const value=await read();
    if(value!==undefined) return value;
    if(performance.now()>end)throw Error("Timeout waiting for "+name);
    await new Promise<void>(resolve=>setTimeout(resolve,Math.min(40,Math.max(1,(ms-end+performance.now())/4))));
  }
}
async function find(name:string,ms=5000){return wait(name,async()=>pick(await controls(),name,screen),ms)}
async function tap(at:Pair){await ask({from:at,to:at,seconds:0.06})}
async function capture(stage:string){
  const picture=join(home,stage+".png");
  const reply=await ask({layers:picture});
  await composite(picture,reply.layers as string[]);
}
function report(stage:string,begin:number,ack=performance.now()){
 const row={stage,ack:ack-begin,observed:performance.now()-begin};
 appendFileSync(join(home,"times.jsonl"),JSON.stringify(row)+"\n");
 console.log(row);
}
try{
 await host.ask();
 const ready=performance.now();
 await find("Enter code instead",60000);
 report("launch",start,ready);
 const tree=await controls();
 if(tree.some(c=>c.label.startsWith("Runtime version: exposdk:"))){
   await tap(centre(await find("Close")));
   await wait("onboarding dismissal",async()=>!(await controls()).some(c=>c.label.startsWith("Runtime version: exposdk:"))||undefined);
 }
 await capture("startup");
 const begin=performance.now();
 await tap(centre(await find("Enter code instead")));
 const ack=performance.now();
 await find("Address");
 await find("2_key");
 report("manual",begin,ack);
 await capture("manual");
 const address=(await fields()).find(f=>f.keyboard===3);
 if(!address)throw Error("No address field");
 const focus=performance.now();
 await tap(centre({...address,id:"",label:"",value:"",type:""}));
 const touched=performance.now();
 await wait("address focus",async()=>(await fields()).find(f=>f.keyboard===3&&f.focused));
 report("focus",focus,touched);
 const typed=performance.now();
 await ask({type:"127.0.0.1"});
 const inserted=performance.now();
 await wait("typed address",async()=>(await fields("127.0.0.1")).find(f=>f.keyboard===3&&f.focused&&f.matches));
 report("type",typed,inserted);
 await capture("address");
 console.log(await fields("127.0.0.1"));
} catch(error){
 if(host.process.exitCode===null && host.process.signalCode===null){
 console.log(await fields());
 await capture("failure");
 }
 throw error;
} finally{
 clearTimeout(deadline);
 await host.close();
 await closeCompositor();
}
