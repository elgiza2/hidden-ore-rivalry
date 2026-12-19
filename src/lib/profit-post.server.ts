// Profit-boost community post. Owner /101 button or keyed endpoint.
import { plainButton, tgButton } from "./tg-buttons";
const CAPTION=["<b>BOOST YOUR GRAM EARNINGS</b>","","<b>Upgrade your server and mine more every hour.</b>","","<b>BOOST and TURBO servers are live for a limited time.</b>","","<b>Watch clicked ads, complete tasks and invite friends to earn even more.</b>","","<b>Withdrawals up to 0.05 GRAM are automatic.</b>"].join("\n");
export async function postProfitCommunity() {
 const token=process.env["ZRO_BOT_TOKEN"]?.trim(); if(!token) return {ok:false,channel:"@oraien",messageId:null,error:"token missing"};
 const channel="@oraien"; const button=tgButton("[Open Bo #g]",{url:"https://t.me/Ceyominibot?startapp=servers"});
 const send=async(markup:unknown)=>{const r=await fetch(`https://api.telegram.org/bot${token}/sendPhoto`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:channel,photo:"https://hidden-ore-rivalry.lovable.app/boost-offer.jpg",caption:CAPTION,parse_mode:"HTML",reply_markup:markup}),signal:AbortSignal.timeout(20000)});const j=await r.json().catch(()=>({})) as any;return{ok:r.ok&&!!j.ok,messageId:j.result?.message_id??null,error:j.description??null};};
 let r=await send({inline_keyboard:[[button]]}); if(!r.ok)r=await send({inline_keyboard:[[plainButton(button)]]});
 return {channel,...r};
}
