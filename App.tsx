import React, { useState, useEffect, useMemo } from 'react';
import { collection, doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import Navigation from './components/Navigation';
import ResultsList from './components/ResultsList';
import ParticipantList from './components/ParticipantList';
import Dashboard from './components/Dashboard';
import Settings from './components/Settings';
import { 
  HouseColor, Gender, HouseStats, EventType, Participant, WinnerProfile, PointsConfig, EventLimitsConfig 
} from './types';
import { 
  EVENTS_TAHAP_1, EVENTS_TAHAP_2, EVENTS_TERBUKA, POINTS_INDIVIDUAL, POINTS_RELAY, POINTS_TARIK_TALI
} from './constants';

function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [registrations, setRegistrations] = useState<Record<string, Participant[]>>({});
  const [results, setResults] = useState<Record<string, WinnerProfile[]>>({});
  
  const [pointsConfig, setPointsConfig] = useState<PointsConfig>({
    individu: POINTS_INDIVIDUAL,
    relay: POINTS_RELAY,
    tarikTali: POINTS_TARIK_TALI
  });

  const [eventLimits, setEventLimits] = useState<EventLimitsConfig>({
    maxIndividual: 3,
    maxRelay: 2
  });

  useEffect(() => {
    const testConnection = async () => {
      try {
        await getDoc(doc(db, 'appData', 'connection_test'));
      } catch (error: any) {
        if (error.message && error.message.includes('offline')) {
          alert("Ralat: Tidak dapat menyambung ke pangkalan data (Offline).");
        } else {
          alert("Ralat Sambungan Firebase: " + error.message);
        }
      }
    };
    testConnection();

    const unsubRegs = onSnapshot(doc(db, 'appData', 'registrations'), (docSnap) => {
      if (docSnap.exists()) setRegistrations(docSnap.data().data || {});
    }, (error) => alert("Ralat Firebase: " + error.message));

    const unsubResults = onSnapshot(doc(db, 'appData', 'results'), (docSnap) => {
      if (docSnap.exists()) setResults(docSnap.data().data || {});
    });

    const unsubPoints = onSnapshot(doc(db, 'appData', 'pointsConfig'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPointsConfig({ individu: data.individu || POINTS_INDIVIDUAL, relay: data.relay || POINTS_RELAY, tarikTali: data.tarikTali || POINTS_TARIK_TALI });
      }
    });

    const unsubLimits = onSnapshot(doc(db, 'appData', 'eventLimits'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setEventLimits({ maxIndividual: data.maxIndividual ?? 3, maxRelay: data.maxRelay ?? 2 });
      }
    });

    return () => { unsubRegs(); unsubResults(); unsubPoints(); unsubLimits(); };
  }, []);

  const handleUpdateRegistration = async (key: string, participants: Participant[]) => {
    const newRegs = { ...registrations, [key]: participants };
    setRegistrations(newRegs);
    try { await setDoc(doc(db, 'appData', 'registrations'), { data: newRegs }); }
    catch (error: any) { alert("Gagal simpan pendaftaran: " + error.message); }
  };

  const handleBulkRegistration = async (newRegistrations: Record<string, Participant[]>) => {
    const mergedRegs = { ...registrations };
    const allEvents = [...EVENTS_TAHAP_1, ...EVENTS_TAHAP_2, ...EVENTS_TERBUKA];
    Object.entries(newRegistrations).forEach(([key, newParticipants]) => {
      const parts = key.split('_');
      const eventId = parts.slice(3).join('_');
      const eventDef = allEvents.find(e => e.id === eventId);
      const maxParticipants = eventDef ? eventDef.maxParticipants : 99;
      if (mergedRegs[key]) {
        const existing = [...mergedRegs[key]];
        newParticipants.forEach((p) => {
          const existingIndex = existing.findIndex(e => e && e.name && p.name && e.name.toLowerCase().trim() === p.name.toLowerCase().trim());
          if (existingIndex >= 0) { existing[existingIndex] = p; }
          else {
            let inserted = false;
            for (let i = 0; i < existing.length; i++) { if (!existing[i] || !existing[i].name) { existing[i] = p; inserted = true; break; } }
            if (!inserted) { if (existing.filter(e => e && e.name).length < maxParticipants) existing.push(p); }
          }
        });
        mergedRegs[key] = existing;
      } else {
        mergedRegs[key] = newParticipants.length > maxParticipants ? newParticipants.slice(0, maxParticipants) : newParticipants;
      }
    });
    setRegistrations(mergedRegs);
    try { await setDoc(doc(db, 'appData', 'registrations'), { data: mergedRegs }); }
    catch (error) { console.error("Error saving bulk registrations:", error); }
  };

  const handleSaveResult = async (eventId: string, year: number, gender: Gender, positions: WinnerProfile[]) => {
    const key = `${eventId}_${year}_${gender}`;
    const newRes = { ...results, [key]: positions };
    setResults(newRes);
    try { await setDoc(doc(db, 'appData', 'results'), { data: newRes }); }
    catch (error) { console.error("Error saving results:", error); }
  };

  const handleUpdatePoints = async (config: PointsConfig) => {
    setPointsConfig(config);
    try { await setDoc(doc(db, 'appData', 'pointsConfig'), config); }
    catch (error) { console.error("Error saving points config:", error); }
  };

  const handleUpdateEventLimits = async (config: EventLimitsConfig) => {
    setEventLimits(config);
    try { await setDoc(doc(db, 'appData', 'eventLimits'), config); }
    catch (error) { console.error("Error saving event limits:", error); }
  };

  const handleClearData = async (type: 'participants' | 'results' | 'all') => {
    try {
      if (type === 'participants' || type === 'all') {
        setRegistrations({});
        await setDoc(doc(db, 'appData', 'registrations'), { data: {} });
      }
      if (type === 'results' || type === 'all') {
        setResults({});
        await setDoc(doc(db, 'appData', 'results'), { data: {} });
      }
    } catch (error) { 
      console.error("Error clearing Firebase data:", error); 
    }
    setTimeout(() => window.location.reload(), 500);
  };

  const stats: HouseStats[] = useMemo(() => {
    const initialStats: Record<HouseColor, HouseStats> = Object.values(HouseColor).reduce((acc, house) => {
      acc[house] = { house, totalPoints: 0, gold: 0, silver: 0, bronze: 0, pointsTahap1: 0, pointsTahap2: 0 };
      return acc;
    }, {} as Record<HouseColor, HouseStats>);

    (Object.entries(results) as [string, WinnerProfile[]][]).forEach(([key, positions]) => {
      const parts = key.split('_');
      const yearStr = parts[parts.length - 2];
      const year = parseInt(yearStr);
      const eventId = parts.slice(0, parts.length - 2).join('_');
      const allEvents = [...EVENTS_TAHAP_1, ...EVENTS_TAHAP_2, ...EVENTS_TERBUKA];
      const eventDef = allEvents.find(e => e.id === eventId);
      if (!eventDef) return;
      const isTarikTali = eventDef.id === 'khas_tariktali';
      if (eventDef.type === EventType.KHUSUS && !isTarikTali) {
        positions.forEach((p) => { if (p.customScore && initialStats[p.house]) initialStats[p.house].totalPoints += p.customScore; });
      } else {
        const isRelay = eventDef.type === EventType.RELAY;
        let pointSystem = pointsConfig.individu;
        if (isRelay) pointSystem = pointsConfig.relay;
        if (isTarikTali) pointSystem = pointsConfig.tarikTali;
        if (Array.isArray(positions)) {
          positions.forEach((winner, index) => {
            const house = winner.house;
            if (!initialStats[house]) return;
            const points = pointSystem[index] || 0;
            initialStats[house].totalPoints += points;
            if (index === 0) initialStats[house].gold++;
            if (index === 1) initialStats[house].silver++;
            if (index === 2) initialStats[house].bronze++;
            if (year <= 3 && year > 0) initialStats[house].pointsTahap1 += points;
            else if (year > 3) initialStats[house].pointsTahap2 += points;
          });
        }
      }
    });
    return Object.values(initialStats);
  }, [results, pointsConfig]);

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <Navigation activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="flex-grow pb-20 md:pb-0">
        {activeTab === 'dashboard' && <Dashboard stats={stats} results={results} pointsConfig={pointsConfig}/>}
        {activeTab === 'participants' && <ParticipantList registrations={registrations}/>}
        {activeTab === 'results_list' && <ResultsList results={results} stats={stats} pointsConfig={pointsConfig}/>}
        {activeTab === 'settings' && (
          <Settings
            pointsConfig={pointsConfig}
            onUpdatePoints={handleUpdatePoints}
            eventLimits={eventLimits}
            onUpdateEventLimits={handleUpdateEventLimits}
            registrations={registrations}
            onUpdateRegistration={handleUpdateRegistration}
            onBulkRegistration={handleBulkRegistration}
            results={results}
            onSaveResult={handleSaveResult}
            onClearData={handleClearData}
            stats={stats}
          />
        )}
      </main>
    </div>
  );
}

export default App;
