import React from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import RequestsScreen from './components/RequestsScreen';
const inbox=[
 {chatId:'a',requestStatus:'pending',requestSenderId:'u2',requestSenderName:'سارة محمود',otherPersonName:'سارة محمود',otherPersonId:'u2',tripInfo:'حدائق أكتوبر ← الشيخ زايد',lastMessage:'طلب انضمام: مقعد واحد، بنزل عند مدخل الحي',requestSentAt:Date.now()-120000},
 {chatId:'b',requestStatus:'pending',requestSenderId:'u3',requestSenderName:'مصطفى حسن',otherPersonName:'مصطفى حسن',otherPersonId:'u3',tripInfo:'حدائق أكتوبر ← الشيخ زايد',lastMessage:'مقعدين ومعايا شنطة صغيرة',requestSentAt:Date.now()-600000},
 {chatId:'c',requestStatus:'accepted',otherPersonName:'نور خالد',tripInfo:'الحي السابع ← مول العرب',lastMessage:'تمام، مستنيك'},
 {chatId:'d',requestStatus:'pending',requestSenderId:'me',otherPersonName:'كريم مصطفى',tripInfo:'الهرم ← المعادي',lastMessage:'طلب مرسل'},
];
createRoot(document.getElementById('root')).render(<div className="min-h-screen bg-slate-50"><RequestsScreen trips={[{userId:'me',type:'offer',status:'open',from:'الحي السابع',to:'مول العرب',time:'07:00',date:'2026-11-29',cost:20,seats:1,joinedMembers:[{seats:2}]}]} myInbox={inbox} user={{uid:'me'}} isDarkMode={false} isGuest={false} handleTripAction={()=>{}} setActiveChat={()=>{}} setPublicProfileUserId={()=>{}} formatShortSentTime={()=> 'منذ دقيقتين'} onLogin={()=>{}}/></div>);
