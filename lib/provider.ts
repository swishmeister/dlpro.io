const cache = new Map<string,{expires:number,data:unknown}>();
export async function provider(path:string,ttl=300_000,timeout=25_000):Promise<any>{
 const hit=cache.get(path);if(hit && hit.expires>Date.now())return hit.data;
 const r=await fetch(`https://api.deadlock-api.com${path}`,{signal:AbortSignal.timeout(timeout),headers:{Accept:'application/json'}});
 if(!r.ok){const err:any=new Error(r.status===404?'Match metadata is not available in the provider archive.':r.status===429?'Provider rate limit reached. Try again later.':`Deadlock API is unavailable (${r.status}).`);err.status=r.status;err.retryAfter=r.headers.get('retry-after');throw err;}
 const data=await r.json();
 if(ttl>0){if(cache.size>100)cache.delete(cache.keys().next().value!);cache.set(path,{data,expires:Date.now()+ttl});}
 return data;
}
export function apiError(e:any){return Response.json({error:e.message || 'Unable to load data.',retryAfter:e.retryAfter || null},{status:[400,404,429,503,504].includes(e.status)?e.status:502,...(e.retryAfter?{headers:{'Retry-After':e.retryAfter}}:{})});}
