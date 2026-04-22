import React, { useState } from 'react';
import { Upload, FileText, CheckCircle, XCircle, AlertTriangle, Download, Info, ArrowRight, RefreshCw } from 'lucide-react';
import { HouseColor, Gender, Participant } from '../types';
import { EVENTS_TAHAP_1, EVENTS_TAHAP_2, EVENTS_TERBUKA } from '../constants';

interface CsvImportProps {
  onBulkRegistration: (newRegistrations: Record<string, Participant[]>) => void;
}

const CsvImport: React.FC<CsvImportProps> = ({ onBulkRegistration }) => {
  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<string[][]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [errorLog, setErrorLog] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [step, setStep] = useState<'upload' | 'preview' | 'done'>('upload');
  const [successCount, setSuccessCount] = useState(0);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      parseFileForPreview(selectedFile);
    }
  };

  // Helper to parse CSV line respecting quotes and delimiter
  const parseCSVLine = (text: string, delimiter: string) => {
    const result = [];
    let start = 0;
    let inQuotes = false;
    
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '"') {
            inQuotes = !inQuotes;
        } else if (text[i] === delimiter && !inQuotes) {
            let field = text.substring(start, i).trim();
            if (field.startsWith('"') && field.endsWith('"')) {
                field = field.substring(1, field.length - 1);
            }
            result.push(field);
            start = i + 1;
        }
    }
    let lastField = text.substring(start).trim();
    if (lastField.startsWith('"') && lastField.endsWith('"')) {
        lastField = lastField.substring(1, lastField.length - 1);
    }
    result.push(lastField);
    return result;
  };

  const parseFileForPreview = (file: File) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      let text = event.target?.result as string;
      if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1); // Remove BOM

      const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
      if (lines.length === 0) return;

      // Detect Delimiter (Comma or Semicolon)
      const firstLine = lines[0];
      const commaCount = (firstLine.match(/,/g) || []).length;
      const semiCount = (firstLine.match(/;/g) || []).length;
      const delimiter = semiCount > commaCount ? ';' : ',';

      // Parse first few lines
      const rows = lines.slice(0, 6).map(line => parseCSVLine(line, delimiter));
      
      setHeaders(rows[0]);
      setParsedRows(rows.slice(1));
      setStep('preview');
      setErrorLog([]);
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = () => {
    if (!file) return;
    setIsProcessing(true);
    setErrorLog([]);
    setSuccessCount(0);

    const reader = new FileReader();
    reader.onload = (event) => {
      let text = event.target?.result as string;
      if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

      const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
      
      // Detect Delimiter again
      const firstLine = lines[0];
      const commaCount = (firstLine.match(/,/g) || []).length;
      const semiCount = (firstLine.match(/;/g) || []).length;
      const delimiter = semiCount > commaCount ? ';' : ',';

      const newRegistrations: Record<string, Participant[]> = {};
      const errors: string[] = [];
      let processed = 0;

      // Determine Column Indices based on Header
      const headerRow = parseCSVLine(lines[0].toLowerCase(), delimiter);
      
      // Default indices
      let idxHouse = 0, idxYear = 1, idxGender = 2, idxEvent = 3, idxName = 4, idxClass = 5;

      // Dynamic mapping if headers exist
      if (headerRow.some(h => h.includes('rumah'))) {
          idxHouse = headerRow.findIndex(h => h.includes('rumah'));
          idxYear = headerRow.findIndex(h => h.includes('tahun'));
          idxGender = headerRow.findIndex(h => h.includes('jantina'));
          idxEvent = headerRow.findIndex(h => h.includes('acara'));
          
          // FIX: Prioritize 'peserta' or 'murid'. If using 'nama', ensure it is NOT 'nama acara'
          idxName = headerRow.findIndex(h => h.includes('peserta') || h.includes('murid'));
          if (idxName === -1) {
             // Find index of 'nama' but exclude the one that is 'nama acara' (which equals idxEvent)
             idxName = headerRow.findIndex((h, idx) => h.includes('nama') && idx !== idxEvent);
          }
          
          idxClass = headerRow.findIndex(h => h.includes('kelas'));
      }

      // Check if critical columns found
      if (idxHouse === -1 || idxName === -1 || idxEvent === -1) {
          errors.push("Gagal mengesan kolum 'Rumah', 'Nama Peserta', atau 'Acara'. Sila pastikan header betul.");
          setErrorLog(errors);
          setIsProcessing(false);
          return;
      }

      // Process Data Rows (Skip header)
      for (let i = 1; i < lines.length; i++) {
        const cols = parseCSVLine(lines[i], delimiter);
        
        if (cols.length < 3) continue; // Skip empty/malformed lines

        const houseRaw = cols[idxHouse] || '';
        const yearRaw = cols[idxYear] || '0';
        const genderRaw = cols[idxGender] || '';
        const eventNameRaw = cols[idxEvent] || '';
        const nameRaw = cols[idxName] || '';
        const classRaw = cols[idxClass] || '';

        // Check if row is effectively empty (Excel often adds rows with just commas)
        if (!houseRaw.trim() && !nameRaw.trim() && !eventNameRaw.trim()) {
            continue;
        }

        // Validation & Logic (Same as before)
        const name = nameRaw.replace(/\s+/g, ' ').trim(); 
        const className = classRaw.replace(/\s+/g, ' ').trim();

        // SAFETY CHECK: Ensure Name is not an Event Name (Common mapping error)
        const isLikelyEventName = /^(100m|200m|4x|lompat|lontar|80m)/i.test(name);
        if (isLikelyEventName) {
             errors.push(`Baris ${i + 1}: Nama '${name}' kelihatan seperti nama acara. Mungkin kolum tertukar.`);
             continue;
        }

        const houseKey = Object.values(HouseColor).find(h => h === houseRaw.toUpperCase());
        if (!houseKey) { errors.push(`Baris ${i + 1}: Rumah '${houseRaw}' tidak sah.`); continue; }

        const year = parseInt(yearRaw);
        if (isNaN(year)) { errors.push(`Baris ${i + 1}: Tahun '${yearRaw}' tidak sah.`); continue; }

        const gender = genderRaw.toUpperCase().startsWith('L') ? 'L' : genderRaw.toUpperCase().startsWith('P') ? 'P' : '';
        if (!gender) { errors.push(`Baris ${i + 1}: Jantina '${genderRaw}' tidak sah.`); continue; }

        const allEvents = [...EVENTS_TAHAP_1, ...EVENTS_TAHAP_2, ...EVENTS_TERBUKA];
        const eventList = year <= 3 ? EVENTS_TAHAP_1 : EVENTS_TAHAP_2;
        
        let targetEvent = eventList.find(e => 
            e.name.toLowerCase().replace(/\s/g,'') === eventNameRaw.toLowerCase().replace(/\s/g,'') ||
            e.id === eventNameRaw
        );
        
        if (!targetEvent) {
             targetEvent = allEvents.find(e => 
                e.name.toLowerCase().replace(/\s/g,'') === eventNameRaw.toLowerCase().replace(/\s/g,'') ||
                e.id === eventNameRaw
             );
        }

        if (!targetEvent) { errors.push(`Baris ${i + 1}: Acara '${eventNameRaw}' tidak dijumpai.`); continue; }

        const key = `${houseKey}_${year}_${gender}_${targetEvent.id}`;
        if (!newRegistrations[key]) newRegistrations[key] = [];

        if (newRegistrations[key].length >= targetEvent.maxParticipants) {
            errors.push(`Baris ${i + 1}: Had maksimum (${targetEvent.maxParticipants}) dicapai untuk ${targetEvent.name} (${houseKey}).`);
            continue;
        }

        const exists = newRegistrations[key].find(p => p.name.toLowerCase() === name.toLowerCase());
        if (!exists) {
            newRegistrations[key].push({ name, className });
            processed++;
        }
      }

      if (processed > 0) {
          onBulkRegistration(newRegistrations);
      }
      
      setSuccessCount(processed);
      setErrorLog(errors);
      setStep('done');
      setIsProcessing(false);
    };
    reader.readAsText(file);
  };

  const reset = () => {
      setFile(null);
      setParsedRows([]);
      setStep('upload');
      setErrorLog([]);
      setSuccessCount(0);
  };

  return (
    <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
        <div className="p-6 border-b border-gray-200 bg-slate-50">
           <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <FileText className="w-6 h-6 text-green-600" />
              Import Peserta (CSV)
           </h2>
        </div>

        <div className="p-6">
           {step === 'upload' && (
               <div className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg p-12 bg-gray-50 hover:bg-white transition-colors">
                  <input type="file" accept=".csv" onChange={handleFileChange} className="hidden" id="csv-upload" />
                  <label htmlFor="csv-upload" className="cursor-pointer flex flex-col items-center">
                      <Upload className="w-12 h-12 text-gray-400 mb-3" />
                      <span className="text-sm font-medium text-gray-700">Klik untuk pilih fail CSV</span>
                  </label>
                  <p className="text-xs text-gray-400 mt-2">Format: Rumah, Tahun, Jantina, Acara, Nama, Kelas</p>
               </div>
           )}

           {step === 'preview' && (
               <div className="animate-fadeIn">
                   <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                       <Info className="w-5 h-5 text-blue-500" /> Semak Data (5 Baris Pertama)
                   </h3>
                   <div className="overflow-x-auto border rounded-lg mb-6">
                       <table className="w-full text-sm text-left">
                           <thead className="bg-gray-100 uppercase text-xs font-bold text-gray-600">
                               <tr>
                                   {headers.map((h, i) => <th key={i} className="px-4 py-2 border-b">{h}</th>)}
                               </tr>
                           </thead>
                           <tbody>
                               {parsedRows.map((row, i) => (
                                   <tr key={i} className="border-b last:border-0 hover:bg-gray-50">
                                       {row.map((cell, j) => <td key={j} className="px-4 py-2">{cell}</td>)}
                                   </tr>
                               ))}
                           </tbody>
                       </table>
                   </div>
                   <div className="flex gap-3">
                       <button onClick={reset} className="px-4 py-2 text-gray-600 font-bold hover:bg-gray-100 rounded-lg">Batal</button>
                       <button onClick={handleConfirmImport} disabled={isProcessing} className="px-6 py-2 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 flex items-center gap-2">
                           {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                           Sahkan & Import
                       </button>
                   </div>
               </div>
           )}

           {step === 'done' && (
               <div className="text-center py-8 animate-fadeIn">
                   <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${successCount > 0 ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>
                       {successCount > 0 ? <CheckCircle className="w-8 h-8" /> : <XCircle className="w-8 h-8" />}
                   </div>
                   <h3 className="text-2xl font-bold text-gray-900 mb-2">Proses Selesai</h3>
                   <p className="text-gray-600 mb-6">
                       Berjaya mengimport <strong>{successCount}</strong> peserta. 
                       {errorLog.length > 0 && ` Terdapat ${errorLog.length} ralat.`}
                   </p>
                   
                   {errorLog.length > 0 && (
                       <div className="bg-red-50 border border-red-100 rounded-lg p-4 text-left max-h-60 overflow-y-auto mb-6 mx-auto max-w-2xl">
                           <h4 className="font-bold text-red-800 text-xs uppercase mb-2">Log Ralat:</h4>
                           <ul className="space-y-1">
                               {errorLog.map((e, i) => <li key={i} className="text-xs text-red-600 font-mono">{e}</li>)}
                           </ul>
                       </div>
                   )}

                   <button onClick={reset} className="px-6 py-2 bg-slate-900 text-white font-bold rounded-lg hover:bg-slate-800">
                       Import Fail Lain
                   </button>
               </div>
           )}
        </div>
    </div>
  );
};

export default CsvImport;