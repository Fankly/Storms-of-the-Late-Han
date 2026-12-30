import { run, type Jobs, type Request, type Response } from './jobs.ts';

/** One cancellable job per worker. A stale preview never commits game state. */
export function compute<R extends Request>(request:R,signal?:AbortSignal):Promise<Jobs[R['kind']]['output']> {
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    let worker:Worker|undefined;
    function stop(){
      signal?.removeEventListener('abort',abort);
      worker?.terminate();
      worker=undefined;
    }
    function abort(){stop();reject(signal?.reason)}
    function local(){
      stop();
      try{resolve(run(request))}catch(error){reject(error)}
    }
    try{
      worker=new Worker(new URL('./compute.worker.ts',import.meta.url),{type:'module',name:request.kind});
      signal?.addEventListener('abort',abort,{once:true});
      worker.onmessage=({data}:MessageEvent<Response<R['kind']>>)=>{
        stop();
        if(data.ok)resolve(data.value);
        else reject(new Error(data.message));
      };
      worker.onerror=event=>{event.preventDefault();local()};
      worker.onmessageerror=local;
      worker.postMessage(request);
    }catch{local()}
  });
}
