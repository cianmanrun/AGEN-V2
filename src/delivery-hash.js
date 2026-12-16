import {sha256} from '@noble/hashes/sha256';

export async function hashFile(file,signal){
  const digest=sha256.create();
  const chunkSize=1024*1024;
  try{
    for(let start=0;start<file.size;start+=chunkSize){
      signal.throwIfAborted();
      digest.update(new Uint8Array(await file.slice(start,start+chunkSize).arrayBuffer()));
    }
    signal.throwIfAborted();
    return Array.from(digest.digest(),b=>b.toString(16).padStart(2,'0')).join('');
  }finally{digest.destroy();}
}
