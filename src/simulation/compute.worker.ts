import {run,type Request,type Response} from './jobs.ts';
import {errorText} from '../core/util.ts';

self.onmessage=(event:MessageEvent<Request>)=>{
  let response:Response;
  try {response={ok:true,value:run(event.data)};}
  catch(error){response={ok:false,message:errorText(error)};}
  self.postMessage(response);
};
