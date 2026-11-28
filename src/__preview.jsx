import React from 'react';
import { createRoot } from 'react-dom/client';
import RequestsScreen from './components/RequestsScreen';
const trips=[{id:'1',userId:'me',type:'offer',status:'open',from:'الحي السابع',to:'مول العرب',time:'7:00 ص',date:'2026-11-29',cost:20,seats:3,joinedMembers:[{seats:2}]}];
const inbox=[['سارة محمود','مقعد واحد · بتركب عند مدخل الحي السابع',true],['مصطفى حسن','مقعدين · معاه شنطة صغيرة',false],['نور خالد','مقعد واحد · عايزة تنزل مول العرب',true]].map((x,i)=>({chatId:'c'+i,requestStatus:'pending',requestSenderId:'u'+i,requestSenderName:x[0],otherPersonName:x[0],otherPersonVerified:x[2],lastMessage:x[1]}));
createRoot(document.getElementById('root')).render(<div className="min-h-screen bg-slate-50 flex"><RequestsScreen onBack={()=>{}} trips={trips} myInbox={inbox} user={{uid:'me'}} handleTripAction={()=>{}} setActiveChat={()=>{}} setPublicProfileUserId={()=>{}} formatShortSentTime={()=>'الآن'}/></div>);
