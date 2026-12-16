import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Truck,
  Camera,
  Upload,
  Scale,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Eye,
  Trash2,
  X,
  CheckCircle2,
  AlertTriangle,
  Package,
  RefreshCw,
  Link2,
} from 'lucide-react';
import { SUGGESTED_MATERIALS, SUGGESTED_RACKS_BOXES } from '../config';
import {
  AppSettings,
  GateDirection,
  GateLogRecord,
  PartyRecord,
  SaleRecord,
  StockBatchRecord,
  StoredGatePhoto,
} from '../types';
import { WorkflowCarryover } from '../utils/workflow';
import {
  downloadGatePassPdf,
  generateBatchId,
  generateGatePassNo,
  generateGatePhotoId,
  resolveOrSynthesizeGatePhoto,
  saveGatePhoto,
} from '../services/gatePhotoStore';
import { compressImageFileToDataUrl } from '../services/proofStore';
import { formatDisplayDate, formatKg, getTodayISO, round2 } from '../utils/formatters';
import { FormModal } from '../components/FormModal';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import {
  DatePreset,
  getDatePresetRange,
  isDateWithinRange,
  LedgerFilterBar,
} from '../components/LedgerFilterBar';

export interface GateEntryInput {
  date: string;
  time: string;
  direction: GateDirection;
  gatePassNo: string;
  vehicleNo: string;
  driverName: string;
  partyName: string;
  material: string;
  grossKg: number;
  tareKg: number;
  netScaleKg: number;
  rackBox: string;
  batchId: string;
  photoId: string;
  notes: string;
  createStockBatch?: boolean;
  batchRatePerKg?: number;
}

interface GateScreenProps {
  gateLogs: GateLogRecord[];
  stockBatches: StockBatchRecord[];
  parties: PartyRecord[];
  sales?: SaleRecord[];
  existingMaterials: string[];
  settings: AppSettings;
  saving: boolean;
  carryover?: WorkflowCarryover | null;
  onCarryoverHandled?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onAddGateEntry: (input: GateEntryInput) => Promise<boolean>;
  onDeleteGateEntry: (rowNumber: number) => Promise<boolean>;
}

function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export const GateScreen: React.FC<GateScreenProps> = ({
  gateLogs,
  stockBatches,
  parties,
  sales = [],
  existingMaterials,
  settings,
  saving,
  carryover,
  onCarryoverHandled,
  onNotify,
  onAddGateEntry,
  onDeleteGateEntry,
}) => {
  const [directionFilter, setDirectionFilter] = useState<'all' | GateDirection>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedParty, setSelectedParty] = useState('ALL');
  const [selectedItem, setSelectedItem] = useState('ALL');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GateLogRecord | null>(null);
  const [viewingGate, setViewingGate] = useState<{
    rec: GateLogRecord;
    photo: StoredGatePhoto;
  } | null>(null);

  // Form state
  const [direction, setDirection] = useState<GateDirection>('Gate In');
  const [date, setDate] = useState(getTodayISO());
  const [time, setTime] = useState(getCurrentTimeHHMM());
  const [gatePassNo, setGatePassNo] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [partyName, setPartyName] = useState('');
  const [material, setMaterial] = useState('Copper Wire Scrap');
  const [scaleMode, setScaleMode] = useState<'gross_tare' | 'direct'>('gross_tare');
  const [grossKg, setGrossKg] = useState('');
  const [tareKg, setTareKg] = useState('');
  const [directNetKg, setDirectNetKg] = useState('');
  const [expectedKg, setExpectedKg] = useState('');
  const [rackBox, setRackBox] = useState('Rack A - Box 01');
  const [batchId, setBatchId] = useState('');
  const [createStockBatch, setCreateStockBatch] = useState(true);
  const [batchRatePerKg, setBatchRatePerKg] = useState('');
  const [notes, setNotes] = useState('');
  const [linkedSaleRow, setLinkedSaleRow] = useState('');
  const [carryoverBanner, setCarryoverBanner] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const outboundBatchOptions = useMemo(() => {
    return stockBatches.filter(
      (b) => b.remainingKg > 0.01 || (batchId && b.batchId === batchId)
    );
  }, [stockBatches, batchId]);

  const saleDispatchOptions = useMemo(() => {
    const dispatchedGateOuts = gateLogs.filter((g) => g.direction === 'Gate Out');
    return [...sales]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .slice(0, 40)
      .map((s) => {
        const alreadyDispatched = dispatchedGateOuts.some(
          (g) =>
            g.partyName.trim().toLowerCase() === s.buyer.trim().toLowerCase() &&
            ((s.batchId && g.batchId && g.batchId.toLowerCase() === s.batchId.toLowerCase()) ||
              (g.date === s.date && Math.abs(g.netScaleKg - s.weightKg) <= 2))
        );
        return { sale: s, alreadyDispatched };
      });
  }, [sales, gateLogs]);

  const applyLinkedSale = (rowStr: string) => {
    setLinkedSaleRow(rowStr);
    if (!rowStr) return;
    const match = sales.find((s) => String(s.rowNumber) === rowStr);
    if (!match) return;
    setDate(match.date || getTodayISO());
    setPartyName(match.buyer);
    setMaterial(match.material);
    setExpectedKg(String(match.weightKg));
    if (match.batchId) {
      setBatchId(match.batchId);
      const batchRec = stockBatches.find((b) => b.batchId === match.batchId);
      setRackBox(batchRec?.rackBox || '');
    } else {
      setBatchId('');
      setRackBox('');
    }
    const parts = [
      `Linked Sale: ${match.buyer}`,
      `${formatKg(match.weightKg)} ${match.material}`,
      match.batchId ? `Batch ${match.batchId}` : '',
    ].filter(Boolean);
    setNotes(parts.join(' · '));
  };

  const openModal = (dir: GateDirection) => {
    setDirection(dir);
    setDate(getTodayISO());
    setTime(getCurrentTimeHHMM());
    setGatePassNo(generateGatePassNo(dir));
    setVehicleNo('');
    setDriverName('');
    setPartyName('');
    setMaterial(dir === 'Gate In' ? 'Copper Wire Scrap' : 'Copper');
    setScaleMode('gross_tare');
    setGrossKg('');
    setTareKg('');
    setDirectNetKg('');
    setExpectedKg('');
    setRackBox(dir === 'Gate In' ? 'Rack A - Box 01' : '');
    setBatchId(dir === 'Gate In' ? generateBatchId('G') : '');
    setCreateStockBatch(dir === 'Gate In');
    setBatchRatePerKg('');
    setNotes('');
    setLinkedSaleRow('');
    setCarryoverBanner('');
    setPhotoDataUrl('');
    setFormError('');
    setModalOpen(true);
  };

  useEffect(() => {
    if (!carryover) return;
    const dir: GateDirection = carryover.gateDirection || 'Gate Out';
    setDirection(dir);
    setDate(carryover.date || getTodayISO());
    setTime(getCurrentTimeHHMM());
    setGatePassNo(generateGatePassNo(dir));
    setVehicleNo('');
    setDriverName('');
    setPartyName(carryover.partyName || '');
    setMaterial(carryover.material || (dir === 'Gate In' ? 'Copper Wire Scrap' : 'Copper'));
    setScaleMode('gross_tare');
    setGrossKg('');
    setTareKg('');
    setDirectNetKg('');
    setExpectedKg(carryover.weightKg && carryover.weightKg > 0 ? String(carryover.weightKg) : '');
    setBatchId(carryover.batchId || (dir === 'Gate In' ? generateBatchId('G') : ''));
    const matchedBatch = carryover.batchId
      ? stockBatches.find((b) => b.batchId === carryover.batchId)
      : undefined;
    setRackBox(carryover.rackBox || matchedBatch?.rackBox || (dir === 'Gate In' ? 'Rack A - Box 01' : ''));
    setCreateStockBatch(dir === 'Gate In');
    setBatchRatePerKg('');
    setNotes(carryover.notes || '');
    setLinkedSaleRow(carryover.saleRowNumber ? String(carryover.saleRowNumber) : '');
    setCarryoverBanner(carryover.sourceSummary || 'Pre-filled from Sale dispatch invoice');
    setPhotoDataUrl('');
    setFormError('');
    setModalOpen(true);
    onCarryoverHandled?.();
  }, [carryover, stockBatches, onCarryoverHandled]);

  const handleDirectionSwitch = (dir: GateDirection) => {
    setDirection(dir);
    setGatePassNo(generateGatePassNo(dir));
    setLinkedSaleRow('');
    if (dir === 'Gate In') {
      setBatchId(generateBatchId('G'));
      setRackBox('Rack A - Box 01');
      setCreateStockBatch(true);
    } else {
      setBatchId('');
      setRackBox('');
      setCreateStockBatch(false);
    }
  };

  const handleSelectOutboundBatch = (chosenId: string) => {
    setBatchId(chosenId);
    const match = stockBatches.find((b) => b.batchId === chosenId);
    if (match) {
      setMaterial(match.material);
      setRackBox(match.rackBox);
      if (!expectedKg && match.remainingKg > 0) {
        setExpectedKg(String(match.remainingKg));
      }
    }
  };

  const numGross = Number(grossKg) || 0;
  const numTare = Number(tareKg) || 0;
  const computedNetScaleKg =
    scaleMode === 'gross_tare'
      ? round2(Math.max(0, numGross - numTare))
      : round2(Math.max(0, Number(directNetKg) || 0));

  const numExpected = Number(expectedKg) || 0;
  const weightVariance =
    numExpected > 0 && computedNetScaleKg > 0
      ? round2(computedNetScaleKg - numExpected)
      : null;

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setFormError('');
    try {
      const compressed = await compressImageFileToDataUrl(file, 1024, 0.75);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not process camera image.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!vehicleNo.trim()) {
      setFormError('Please enter Vehicle Number (or "Hand Cart / Self" if walk-in).');
      return;
    }
    if (!partyName.trim()) {
      setFormError('Please enter Supplier or Buyer party name.');
      return;
    }
    if (!material.trim()) {
      setFormError('Please enter material name.');
      return;
    }
    if (computedNetScaleKg <= 0) {
      setFormError('Weighbridge Net Scale Weight must be greater than 0 kg.');
      return;
    }
    if (!photoDataUrl) {
      setFormError('Weighbridge scale or vehicle photo is mandatory. Please click a photo or upload one.');
      return;
    }

    const photoId = generateGatePhotoId(direction);
    saveGatePhoto({
      id: photoId,
      gatePassNo: gatePassNo.trim() || generateGatePassNo(direction),
      direction,
      vehicleNo: vehicleNo.trim().toUpperCase(),
      partyName: partyName.trim(),
      material: material.trim(),
      grossKg: scaleMode === 'gross_tare' ? numGross : computedNetScaleKg,
      tareKg: scaleMode === 'gross_tare' ? numTare : 0,
      netScaleKg: computedNetScaleKg,
      date,
      time: time || getCurrentTimeHHMM(),
      imageDataUrl: photoDataUrl,
      createdAt: new Date().toISOString(),
    });

    const ok = await onAddGateEntry({
      date,
      time: time || getCurrentTimeHHMM(),
      direction,
      gatePassNo: gatePassNo.trim() || generateGatePassNo(direction),
      vehicleNo: vehicleNo.trim().toUpperCase(),
      driverName: driverName.trim(),
      partyName: partyName.trim(),
      material: material.trim(),
      grossKg: scaleMode === 'gross_tare' ? numGross : computedNetScaleKg,
      tareKg: scaleMode === 'gross_tare' ? numTare : 0,
      netScaleKg: computedNetScaleKg,
      rackBox: rackBox.trim(),
      batchId: batchId.trim(),
      photoId,
      notes: notes.trim(),
      createStockBatch: direction === 'Gate In' && createStockBatch,
      batchRatePerKg: Number(batchRatePerKg) || 0,
    });

    if (ok) {
      setModalOpen(false);
    }
  };

  // Filter options
  const partyOptions = useMemo(() => {
    const map = new Map<string, string>();
    parties.forEach((p) => p.name.trim() && map.set(p.name.trim().toLowerCase(), p.name.trim()));
    gateLogs.forEach((g) => g.partyName.trim() && map.set(g.partyName.trim().toLowerCase(), g.partyName.trim()));
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [parties, gateLogs]);

  const materialOptions = useMemo(() => {
    const set = new Set<string>([...SUGGESTED_MATERIALS, ...existingMaterials]);
    gateLogs.forEach((g) => g.material && set.add(g.material));
    return Array.from(set);
  }, [existingMaterials, gateLogs]);

  const rackOptions = useMemo(() => {
    const set = new Set<string>(SUGGESTED_RACKS_BOXES);
    stockBatches.forEach((b) => b.rackBox && set.add(b.rackBox));
    return Array.from(set);
  }, [stockBatches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const partyKey = selectedParty !== 'ALL' ? selectedParty.trim().toLowerCase() : '';
    const itemKey = selectedItem !== 'ALL' ? selectedItem.trim().toLowerCase() : '';

    return [...gateLogs]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .filter((g) => {
        if (directionFilter !== 'all' && g.direction !== directionFilter) return false;
        if (!isDateWithinRange(g.date, fromDate, toDate)) return false;
        if (partyKey && g.partyName.trim().toLowerCase() !== partyKey) return false;
        if (itemKey && g.material.trim().toLowerCase() !== itemKey) return false;
        if (!q) return true;
        return (
          g.gatePassNo.toLowerCase().includes(q) ||
          g.vehicleNo.toLowerCase().includes(q) ||
          g.driverName.toLowerCase().includes(q) ||
          g.partyName.toLowerCase().includes(q) ||
          g.material.toLowerCase().includes(q) ||
          g.batchId.toLowerCase().includes(q) ||
          g.rackBox.toLowerCase().includes(q)
        );
      });
  }, [gateLogs, directionFilter, fromDate, toDate, selectedParty, selectedItem, search]);

  const kpis = useMemo(() => {
    let inKg = 0;
    let outKg = 0;
    let inCount = 0;
    let outCount = 0;
    for (const g of filtered) {
      if (g.direction === 'Gate In') {
        inKg += g.netScaleKg;
        inCount += 1;
      } else {
        outKg += g.netScaleKg;
        outCount += 1;
      }
    }
    return {
      inKg: round2(inKg),
      outKg: round2(outKg),
      netKg: round2(inKg - outKg),
      inCount,
      outCount,
      totalCount: filtered.length,
    };
  }, [filtered]);

  const handleSelectDatePreset = (preset: Exclude<DatePreset, 'custom'>) => {
    setDatePreset(preset);
    const range = getDatePresetRange(preset);
    setFromDate(range.from);
    setToDate(range.to);
  };

  const hasActiveFilters =
    directionFilter !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate) ||
    selectedParty !== 'ALL' ||
    selectedItem !== 'ALL' ||
    Boolean(search.trim());

  const handleResetFilters = () => {
    setDirectionFilter('all');
    setDatePreset('all');
    setFromDate('');
    setToDate('');
    setSelectedParty('ALL');
    setSelectedItem('ALL');
    setSearch('');
  };

  return (
    <div className="space-y-6">
      {/* Header Banner — Deep Industrial Slate & Emerald/Amber Weighbridge Theme */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#0F766E] to-[#1E3A8A] text-white p-5 sm:p-6 shadow-md shadow-slate-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 86% 18%, rgba(52, 211, 153, 0.55), transparent 44%), radial-gradient(circle at 12% 88%, rgba(251, 191, 36, 0.4), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Truck className="w-6 h-6 text-emerald-200" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Gate In / Gate Out &amp; Weighbridge
              </h1>
              <p className="text-xs sm:text-sm text-teal-100/90 mt-0.5">
                Live camera photo verification, digital scale weight (Gross − Tare = Net), and Rack/Box Batch linking
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={() => openModal('Gate In')}
              className="min-h-[46px] px-3 sm:px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap transition-colors"
            >
              <ArrowDownLeft className="w-4 h-4 shrink-0" />
              <span>Gate In</span>
              <span className="hidden sm:inline">(Weigh)</span>
            </button>
            <button
              type="button"
              onClick={() => openModal('Gate Out')}
              className="min-h-[46px] px-3 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F59E0B] hover:from-[#C2410C] hover:to-[#D97706] text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap transition-colors"
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Gate Out</span>
              <span className="hidden sm:inline">(Dispatch)</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column Weighbridge KPI Strip (2x2 on mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white/95 border border-emerald-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">Gate In Weight</p>
          <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold font-mono-num text-emerald-700 truncate">
            +{formatKg(kpis.inKg)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {kpis.inCount} incoming slip{kpis.inCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white/95 border border-orange-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">Gate Out Weight</p>
          <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold font-mono-num text-[#C2410C] truncate">
            −{formatKg(kpis.outKg)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {kpis.outCount} dispatch slip{kpis.outCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white/95 border border-sky-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">Net Yard Flow</p>
          <p
            className={`mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold font-mono-num truncate ${
              kpis.netKg >= 0 ? 'text-sky-800' : 'text-rose-700'
            }`}
          >
            {kpis.netKg >= 0 ? '+' : '−'}
            {formatKg(Math.abs(kpis.netKg))}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">In minus Out</p>
        </div>

        <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">Verified Passes</p>
          <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-extrabold font-mono-num text-slate-900">
            {kpis.totalCount}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-emerald-700 font-semibold">
            Camera &amp; scale logged
          </p>
        </div>
      </div>

      {/* Filters */}
      <LedgerFilterBar
        accent="teal"
        datePreset={datePreset}
        fromDate={fromDate}
        toDate={toDate}
        onSelectDatePreset={handleSelectDatePreset}
        onFromDateChange={(v) => {
          setFromDate(v);
          setDatePreset(v || toDate ? 'custom' : 'all');
        }}
        onToDateChange={(v) => {
          setToDate(v);
          setDatePreset(fromDate || v ? 'custom' : 'all');
        }}
        partyLabel="Party"
        partyAllLabel="All Parties"
        partyOptions={partyOptions.map((n) => ({ value: n, label: n }))}
        selectedParty={selectedParty}
        onPartyChange={setSelectedParty}
        itemLabel="Item Type"
        itemAllLabel="All Materials"
        itemOptions={materialOptions}
        selectedItem={selectedItem}
        onItemChange={setSelectedItem}
        search={search}
        searchPlaceholder="Search Gate Pass #, vehicle, driver, batch ID, rack..."
        onSearchChange={setSearch}
        hasActiveFilters={hasActiveFilters}
        onReset={handleResetFilters}
        summaryText={`Showing ${filtered.length} of ${gateLogs.length} weighbridge entries`}
        statusSlot={
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
            {(['all', 'Gate In', 'Gate Out'] as Array<'all' | GateDirection>).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDirectionFilter(mode)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  directionFilter === mode
                    ? mode === 'Gate Out'
                      ? 'bg-gradient-to-r from-[#EA580C] to-[#D97706] text-white shadow-xs'
                      : 'bg-gradient-to-r from-[#047857] to-[#0D9488] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'all' ? 'All Gate' : mode}
              </button>
            ))}
          </div>
        }
      />

      {/* Gate Log Cards */}
      {filtered.length === 0 ? (
        <div className="bg-white/95 border border-slate-200 rounded-2xl p-10 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
            <Scale className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">No weighbridge gate entries found</h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Record Gate In or Gate Out weighbridge slips with live scale weight and camera proof to eliminate weight leakage.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => openModal('Gate In')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
            >
              + Record Gate In
            </button>
            <button
              type="button"
              onClick={() => openModal('Gate Out')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold cursor-pointer"
            >
              + Record Gate Out
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isGateIn = item.direction === 'Gate In';
            return (
              <article
                key={`${item.rowNumber}-${item.gatePassNo}`}
                className="bg-white/95 border border-slate-200/90 hover:border-teal-300 rounded-2xl p-4 sm:p-5 transition-colors shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span
                        className={`font-bold ${isGateIn ? 'text-emerald-700' : 'text-[#C2410C]'}`}
                      >
                        {item.direction}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num font-bold text-slate-800">{item.gatePassNo}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        {formatDisplayDate(item.date)} {item.time}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-slate-900">
                      {item.partyName} — <span className="text-teal-800">{item.material}</span>
                    </h3>

                    <p className="text-xs text-slate-600 font-mono-num">
                      Vehicle: <strong className="text-slate-900">{item.vehicleNo || '—'}</strong>
                      {item.driverName ? ` · Driver: ${item.driverName}` : ''}
                    </p>

                    {(item.batchId || item.rackBox) && (
                      <p className="text-xs text-slate-600 font-mono-num flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>
                          Batch <strong className="text-slate-900">{item.batchId || '—'}</strong>
                          {item.rackBox ? ` · ${item.rackBox}` : ''}
                        </span>
                      </p>
                    )}

                    {item.notes && (
                      <p className="text-xs text-slate-500">{item.notes}</p>
                    )}
                  </div>

                  {/* Digital Weighbridge Scale Weight Readout Box */}
                  <div className="sm:min-w-[210px] rounded-xl bg-slate-950 text-white px-4 py-3 shrink-0">
                    <p className="text-[11px] font-semibold text-slate-400">Weighbridge Net Weight</p>
                    <p
                      className={`text-2xl font-extrabold font-mono-num mt-0.5 ${
                        isGateIn ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {formatKg(item.netScaleKg)}
                    </p>
                    <p className="text-[11px] font-mono-num text-slate-300 mt-1">
                      Gross {formatKg(item.grossKg)} · Tare {formatKg(item.tareKg)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setViewingGate({ rec: item, photo: resolveOrSynthesizeGatePhoto(item) })
                      }
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-50 border border-teal-200 hover:bg-teal-100 text-teal-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Scale Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const photo = resolveOrSynthesizeGatePhoto(item);
                        downloadGatePassPdf(item, photo, settings);
                        onNotify('success', `Gate Pass ${item.gatePassNo} PDF downloaded`);
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Gate Pass PDF</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add Gate In / Gate Out Modal */}
      <FormModal
        isOpen={modalOpen}
        title={direction === 'Gate In' ? 'Record Gate In (Weighbridge)' : 'Record Gate Out (Dispatch)'}
        subtitle="Capture camera photo and verified scale weight before clearing the yard gate"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Direction Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => handleDirectionSwitch('Gate In')}
              className={`min-h-[44px] rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                direction === 'Gate In'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>Gate In (Incoming)</span>
            </button>
            <button
              type="button"
              onClick={() => handleDirectionSwitch('Gate Out')}
              className={`min-h-[44px] rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                direction === 'Gate Out'
                  ? 'bg-[#EA580C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>Gate Out (Dispatch)</span>
            </button>
          </div>

          {carryoverBanner && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>Linked from previous step:</strong> {carryoverBanner}
              </span>
            </div>
          )}

          {direction === 'Gate Out' && saleDispatchOptions.length > 0 && (
            <div className="p-3.5 rounded-xl bg-orange-50/80 border border-orange-200 space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-orange-950">
                <Link2 className="w-3.5 h-3.5 text-[#C2410C]" />
                <span>Link Sale Dispatch Invoice (Auto-Fill Buyer, Batch &amp; Expected Weight)</span>
              </label>
              <select
                value={linkedSaleRow}
                onChange={(e) => applyLinkedSale(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-orange-300 rounded-xl text-xs font-mono-num text-slate-900 focus:outline-none focus:border-[#C2410C]"
              >
                <option value="">-- Select a Sale invoice to verify at Gate Out --</option>
                {saleDispatchOptions.map(({ sale, alreadyDispatched }) => (
                  <option key={sale.rowNumber} value={String(sale.rowNumber)}>
                    {alreadyDispatched ? '[Dispatched] ' : '[Pending Gate Out] '}
                    {formatDisplayDate(sale.date)} · {sale.buyer} · {sale.material} · {formatKg(sale.weightKg)}
                    {sale.batchId ? ` · Batch ${sale.batchId}` : ''}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-orange-900/80">
                Auto-populates Expected Bill kg so the digital scale immediately flags any dispatch weight mismatch.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[46px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Time</label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[46px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gate Pass #</label>
              <input
                type="text"
                required
                value={gatePassNo}
                onChange={(e) => setGatePassNo(e.target.value)}
                className="w-full min-h-[46px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Number</label>
              <input
                type="text"
                required
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                placeholder="e.g. UP-14-KT-4821"
                className="w-full min-h-[46px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Driver Name</label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Driver full name"
                className="w-full min-h-[46px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {direction === 'Gate In' ? 'Supplier / Party' : 'Buyer / Party'}
              </label>
              <input
                type="text"
                required
                list="gate-parties-list"
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="Enter party name"
                className="w-full min-h-[46px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm"
              />
              <datalist id="gate-parties-list">
                {partyOptions.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Material</label>
              <input
                type="text"
                required
                list="gate-materials-list"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="e.g. Copper Wire Scrap"
                className="w-full min-h-[46px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm"
              />
              <datalist id="gate-materials-list">
                {materialOptions.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Digital Weighbridge Scale Calculator */}
          <div className="rounded-2xl bg-slate-950 text-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold text-slate-200">Weighbridge Scale Weight (Kanta)</span>
              </div>
              <div className="inline-flex p-0.5 bg-slate-800 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setScaleMode('gross_tare')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    scaleMode === 'gross_tare' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  Gross − Tare
                </button>
                <button
                  type="button"
                  onClick={() => setScaleMode('direct')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    scaleMode === 'direct' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  Direct Net kg
                </button>
              </div>
            </div>

            {scaleMode === 'gross_tare' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Gross Weight (Loaded kg)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={grossKg}
                    onChange={(e) => setGrossKg(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-base font-mono-num text-white focus:outline-none focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Tare Weight (Empty kg)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={tareKg}
                    onChange={(e) => setTareKg(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-base font-mono-num text-white focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Direct Scale Reading (Net kg)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={directNetKg}
                  onChange={(e) => setDirectNetKg(e.target.value)}
                  placeholder="Enter exact scale kg"
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-base font-mono-num text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
            )}

            <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-slate-400">LIVE DIGITAL SCALE DISPLAY</p>
                <p className="text-3xl font-extrabold font-mono-num text-emerald-400">
                  {formatKg(computedNetScaleKg)}
                </p>
              </div>
              <div className="text-right">
                <label className="block text-[11px] text-slate-400 mb-1">Expected / Bill kg (Optional)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={expectedKg}
                  onChange={(e) => setExpectedKg(e.target.value)}
                  placeholder="Compare kg"
                  className="w-32 min-h-[38px] px-2.5 py-1 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono-num text-white text-right"
                />
              </div>
            </div>

            {weightVariance !== null && (
              <div
                className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  Math.abs(weightVariance) <= 0.5
                    ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/50'
                    : 'bg-rose-950/80 text-rose-200 border border-rose-600/60'
                }`}
              >
                {Math.abs(weightVariance) <= 0.5 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>Scale weight matches expected weight accurately.</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                    <span>
                      Weight mismatch detected: {weightVariance > 0 ? '+' : ''}
                      {formatKg(weightVariance)} vs expected {formatKg(numExpected)}!
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Rack / Box & Batch Linking */}
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-3">
            <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-[#C2410C]" />
              <span>
                {direction === 'Gate In'
                  ? 'Assign Warehouse Rack / Box & Batch ID'
                  : 'Link Outgoing Stock Batch ID (Anti-Theft Verification)'}
              </span>
            </p>

            {direction === 'Gate In' ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Batch ID</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={batchId}
                        onChange={(e) => setBatchId(e.target.value)}
                        className="flex-1 min-h-[42px] px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-mono-num font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => setBatchId(generateBatchId('G'))}
                        title="Generate new Batch ID"
                        className="min-w-[42px] min-h-[42px] rounded-xl bg-white border border-slate-300 hover:bg-slate-50 flex items-center justify-center cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rack / Box Location</label>
                    <input
                      type="text"
                      list="gate-rack-list"
                      value={rackBox}
                      onChange={(e) => setRackBox(e.target.value)}
                      placeholder="e.g. Rack A - Box 01"
                      className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs"
                    />
                    <datalist id="gate-rack-list">
                      {rackOptions.map((r) => (
                        <option key={r} value={r} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={createStockBatch}
                    onChange={(e) => setCreateStockBatch(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#C2410C]"
                  />
                  <span>
                    <strong>Also add directly to Available_Stock sheet</strong> as a tracked Rack/Box batch using this Net Scale Weight
                  </span>
                </label>

                {createStockBatch && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Estimated Rate per kg (₹) for Stock Valuation (Optional)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      value={batchRatePerKg}
                      onChange={(e) => setBatchRatePerKg(e.target.value)}
                      placeholder="e.g. 750"
                      className="w-full sm:w-52 min-h-[42px] px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-sm font-mono-num"
                    />
                  </div>
                )}
              </>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Stock Batch Being Dispatched
                </label>
                <select
                  value={batchId}
                  onChange={(e) => handleSelectOutboundBatch(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono-num"
                >
                  <option value="">-- Select Batch ID &amp; Rack/Box --</option>
                  {outboundBatchOptions.map((b) => (
                    <option key={b.batchId} value={b.batchId}>
                      {b.batchId} · {b.material} · {b.rackBox} (Avail: {formatKg(b.remainingKg)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Mandatory Camera Photo Capture */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                Mandatory Weighbridge / Vehicle Camera Photo *
              </p>
              {photoDataUrl && (
                <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Photo Attached</span>
                </span>
              )}
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelected}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelected}
              className="hidden"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0F766E] to-[#0284C7] hover:from-[#115E59] hover:to-[#0369A1] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>{photoBusy ? 'Processing...' : 'Click Camera Photo'}</span>
              </button>
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => galleryInputRef.current?.click()}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Upload Scale Slip Photo</span>
              </button>
            </div>

            {photoDataUrl && (
              <div className="relative rounded-xl overflow-hidden border border-slate-300 bg-slate-900">
                <img
                  src={photoDataUrl}
                  alt="Weighbridge scale capture preview"
                  className="w-full max-h-56 object-contain"
                />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl('')}
                  aria-label="Remove photo"
                  className="absolute top-2 right-2 min-w-[34px] min-h-[34px] rounded-lg bg-slate-950/80 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks / Gate Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Scale slip #402 verified, sealed crates"
              className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm"
            />
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {formError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving || photoBusy}
              className={`flex-1 min-h-[48px] px-5 py-3 rounded-xl text-white font-bold text-sm cursor-pointer disabled:opacity-60 transition-all shadow-xs ${
                direction === 'Gate In'
                  ? 'bg-gradient-to-r from-[#047857] to-[#0D9488] hover:from-[#065F46] hover:to-[#0F766E]'
                  : 'bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309]'
              }`}
            >
              {saving ? 'Saving Gate Entry...' : `Save ${direction} (${formatKg(computedNetScaleKg)})`}
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </FormModal>

      {/* Gate Photo & Slip Inspector Modal */}
      {viewingGate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Weighbridge Gate Photo Viewer"
        >
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div
              className={`px-5 py-4 text-white flex items-center justify-between gap-3 ${
                viewingGate.rec.direction === 'Gate In'
                  ? 'bg-gradient-to-r from-[#065F46] to-[#0F766E]'
                  : 'bg-gradient-to-r from-[#9A3412] to-[#D97706]'
              }`}
            >
              <div>
                <p className="text-xs font-mono-num text-white/80">
                  {viewingGate.rec.direction} · {viewingGate.rec.gatePassNo}
                </p>
                <h3 className="text-base font-bold">
                  {viewingGate.rec.partyName} · {formatKg(viewingGate.rec.netScaleKg)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingGate(null)}
                aria-label="Close photo viewer"
                className="min-w-[38px] min-h-[38px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                <img
                  src={viewingGate.photo.imageDataUrl}
                  alt={`Weighbridge proof for ${viewingGate.rec.gatePassNo}`}
                  className="w-full max-h-[52vh] object-contain"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 text-center bg-slate-950 text-white rounded-xl p-3.5">
                <div>
                  <p className="text-[11px] text-slate-400">Gross Weight</p>
                  <p className="text-sm font-bold font-mono-num">{formatKg(viewingGate.rec.grossKg)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Tare Weight</p>
                  <p className="text-sm font-bold font-mono-num">{formatKg(viewingGate.rec.tareKg)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-emerald-300">Net Scale Weight</p>
                  <p className="text-base font-extrabold font-mono-num text-emerald-400">
                    {formatKg(viewingGate.rec.netScaleKg)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    downloadGatePassPdf(viewingGate.rec, viewingGate.photo, settings);
                    onNotify('success', 'Gate Pass PDF downloaded');
                  }}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Gate Pass PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingGate(null)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Gate Log Entry?"
        description={
          deleteTarget
            ? `Delete gate log ${deleteTarget.gatePassNo} for ${deleteTarget.partyName} (${formatKg(deleteTarget.netScaleKg)})?`
            : ''
        }
        deleting={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const ok = await onDeleteGateEntry(deleteTarget.rowNumber);
          if (ok) setDeleteTarget(null);
        }}
      />
    </div>
  );
};
