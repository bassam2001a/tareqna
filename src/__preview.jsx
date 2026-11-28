import React from 'react';
import { createRoot } from 'react-dom/client';
import TrackingView from './components/TrackingView';
createRoot(document.getElementById('root')).render(<TrackingView data={{tripId:'x',otherPersonName:'أحمد علي',tripInfo:'الحي السابع ← مول العرب',requestStatus:'moving'}} isActualDriver={false} onClose={()=>{}} onShare={()=>{}} canCancel={false} />);
