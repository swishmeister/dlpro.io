import {provider,apiError} from '@/lib/provider';
import {normalizeMatch} from '@/lib/deadlock.mjs';
import catalog from '@/lib/data/catalog.json';
export async function GET(request:Request,{params}: {params:Promise<{id:string}>}){
 const {id}=await params;if(!/^[1-9]\d{0,15}$/.test(id)||!Number.isSafeInteger(Number(id)))return Response.json({error:'Enter a valid numeric match ID.'},{status:400});
 try{
 const raw=await provider(`/v1/matches/${id}/metadata?disable_steam=true`);
 const ids=raw.match_info?.players?.map((p:any)=>p.account_id).join(',');
 const profiles=ids?await provider(`/v1/players/steam?account_ids=${ids}`,3600000).catch(()=>[]):[];
 return Response.json(normalizeMatch(raw,catalog,profiles));
 }catch(e){return apiError(e);}
}
