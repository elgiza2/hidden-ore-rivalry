// Keyed profit-boost post to @oraien. POST x-retry-key: PAYOUT_RETRY_KEY
import { createFileRoute } from "@tanstack/react-router";
import { plainButton, tgButton } from "@/lib/tg-buttons";
import { offerKeyOk } from "@/lib/offer";
const CAPTION=["<b>BOOST YOUR GRAM EARNINGS</b>","","<b>Upgrade your server and mine more every hour.</b>","","<b>BOOST and TURBO servers are live for a limited time.</b>","","<b>Watch clicked ads, complete tasks and invite friends to earn even more.</b>","","<b>Withdrawals are automatic under 0.09 GRAM.</b>"].join("\n");
export const Route=createFileRoute("/api/public/offer/profit-community")({server:{handlers:{POST:async({request})=>{
 if(!offerKeyOk(request))return new Response("Unauthorized",{status:401});
 const token=process.env["ZRO_BOT_TOKEN"]; if(!token)return Response.json({ok:false,error:"token missing"},{status:500});
 const origin=new URL(request.url).origin; const button=tgButton("[Open Bo #g]",{url:"https://t.me/Ceyominibot?startapp=servers"});
 const send=async(markup:unknown)=>{const r=await fetch(`https://api.telegram.org/bot${token}/sendPhoto`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:"@oraien",photo:`${origin}/boost-offer.jpg`,caption:CAPTION,parse_mode:"HTML",reply_markup:markup}),signal:AbortSignal.timeout(20000)});const j=await r.json().catch(()=>({})) as any;return{ok:r.ok&&!!j.ok,messageId:j.result?.message_id??null,error:j.description??null};};
 let r=await send({inline_keyboard:[[button]]}); if(!r.ok)r=await send({inline_keyboard:[[plainButton(button)]]});
 return Response.json({channel:"@oraien",...r});
}}}});
