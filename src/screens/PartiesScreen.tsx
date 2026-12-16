import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Phone, Pencil, Trash2, BookOpen, Users, CheckCircle2, X } from 'lucide-react';
import {
  PartyComputedBalance,
  PartyRecord,
  PartyType,
  PurchaseRecord,
  SaleRecord,
} from '../types';
import { WorkflowCarryover } from '../utils/workflow';
import { formatDisplayDate, formatINR, formatKg, round2 } from '../utils/formatters';
import { FormModal } from '../components/FormModal';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';

interface PartiesScreenProps {
  partyBalances: PartyComputedBalance[];
  purchases: PurchaseRecord[];
  sales: SaleRecord[];
  saving: boolean;
  carryover?: WorkflowCarryover | null;
  onCarryoverHandled?: () => void;
  onAdd: (input: {
    name: string;
    type: PartyType;
    phone: string;
    address: string;
    creditLimit: number;
    balance: number;
  }) => Promise<boolean>;
  onUpdate: (
    rowNumber: number,
    input: {
      name: string;
      type: PartyType;
      phone: string;
      address: string;
      creditLimit: number;
      balance: number;
    }
  ) => Promise<boolean>;
  onDelete: (rowNumber: number) => Promise<boolean>;
}

type TypeFilter = 'All' | PartyType;

export const PartiesScreen: React.FC<PartiesScreenProps> = ({
  partyBalances,
  purchases,
  sales,
  saving,
  carryover,
  onCarryoverHandled,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PartyComputedBalance | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PartyRecord | null>(null);
  const [ledgerTarget, setLedgerTarget] = useState<PartyComputedBalance | null>(null);
  const [linkedBanner, setLinkedBanner] = useState<{ partyName: string; summary: string } | null>(
    null
  );

  useEffect(() => {
    if (!carryover?.partyName) return;
    setSearch(carryover.partyName);
    setTypeFilter('All');
    setLinkedBanner({
      partyName: carryover.partyName,
      summary:
        carryover.sourceSummary ||
        `Showing live Khata balance for ${carryover.partyName} from previous step`,
    });
    onCarryoverHandled?.();
  }, [carryover, onCarryoverHandled]);

  const [name, setName] = useState('');
  const [type, setType] = useState<PartyType>('Supplier');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('0');
  const [formError, setFormError] = useState('');

  const openAddModal = () => {
    setEditing(null);
    setName('');
    setType('Supplier');
    setPhone('');
    setAddress('');
    setCreditLimit('0');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (pb: PartyComputedBalance) => {
    setEditing(pb);
    setName(pb.party.name);
    setType(pb.party.type);
    setPhone(pb.party.phone);
    setAddress(pb.party.address);
    setCreditLimit(String(pb.party.creditLimit));
    setFormError('');
    setModalOpen(true);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...partyBalances]
      .sort((a, b) => b.displayBalance - a.displayBalance || a.party.name.localeCompare(b.party.name))
      .filter((pb) => {
        if (typeFilter !== 'All' && pb.party.type !== typeFilter) return false;
        if (!q) return true;
        return (
          pb.party.name.toLowerCase().includes(q) ||
          pb.party.phone.toLowerCase().includes(q) ||
          pb.party.address.toLowerCase().includes(q)
        );
      });
  }, [partyBalances, search, typeFilter]);

  const totals = useMemo(() => {
    let rec = 0;
    let pay = 0;
    for (const pb of filtered) {
      rec += pb.receivableBalance;
      pay += pb.payableBalance;
    }
    return {
      count: filtered.length,
      receivable: round2(rec),
      payable: round2(pay),
    };
  }, [filtered]);

  const computePartyBalanceForSave = (partyName: string, partyType: PartyType): number => {
    const key = partyName.trim().toLowerCase();
    const payable = round2(
      purchases
        .filter((p) => p.supplier.trim().toLowerCase() === key)
        .reduce((s, p) => s + p.balance, 0)
    );
    const receivable = round2(
      sales
        .filter((s) => s.buyer.trim().toLowerCase() === key)
        .reduce((sum, s) => sum + s.balance, 0)
    );
    if (partyType === 'Supplier') return payable;
    if (partyType === 'Buyer') return receivable;
    return round2(receivable + payable);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!name.trim()) {
      setFormError('Please enter party name.');
      return;
    }
    const numCredit = Number(creditLimit) || 0;
    if (numCredit < 0) {
      setFormError('Credit limit cannot be negative.');
      return;
    }

    const computedBalance = computePartyBalanceForSave(name, type);
    const payload = {
      name: name.trim(),
      type,
      phone: phone.trim(),
      address: address.trim(),
      creditLimit: numCredit,
      balance: computedBalance,
    };

    const ok = editing
      ? await onUpdate(editing.party.rowNumber, payload)
      : await onAdd(payload);
    if (ok) {
      setModalOpen(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await onDelete(deleteTarget.rowNumber);
    if (ok) {
      setDeleteTarget(null);
    }
  };

  const ledgerEntries = useMemo(() => {
    if (!ledgerTarget) return [];
    const key = ledgerTarget.party.name.trim().toLowerCase();
    const pItems = purchases
      .filter((p) => p.supplier.trim().toLowerCase() === key)
      .map((p) => ({
        id: `p-${p.rowNumber}`,
        kind: 'Purchase' as const,
        date: p.date,
        material: p.material,
        weightKg: p.weightKg,
        total: p.total,
        settled: p.paid,
        balance: p.balance,
      }));
    const sItems = sales
      .filter((s) => s.buyer.trim().toLowerCase() === key)
      .map((s) => ({
        id: `s-${s.rowNumber}`,
        kind: 'Sale' as const,
        date: s.date,
        material: s.material,
        weightKg: s.weightKg,
        total: s.total,
        settled: s.received,
        balance: s.balance,
      }));
    return [...pItems, ...sItems].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [ledgerTarget, purchases, sales]);

  return (
    <div className="space-y-5">
      {/* Royal Indigo-Violet Module Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#312E81] via-[#4338CA] to-[#7C3AED] text-white p-5 sm:p-6 shadow-md shadow-indigo-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 90% 18%, rgba(167, 139, 250, 0.55), transparent 44%), radial-gradient(circle at 12% 92%, rgba(99, 102, 241, 0.5), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Users className="w-6 h-6 text-indigo-100" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Parties Directory
              </h1>
              <p className="text-xs sm:text-sm text-indigo-100/90 mt-0.5">
                Suppliers &amp; buyers with auto-calculated unpaid balances and credit limits
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[48px] px-5 py-3 rounded-xl bg-white hover:bg-indigo-50 active:scale-[0.99] text-indigo-900 font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Party</span>
          </button>
        </div>
      </div>

      {/* Color-Tinted Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-gradient-to-br from-indigo-50/90 to-white border border-indigo-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-indigo-700">Total Parties</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-indigo-950">{totals.count}</p>
        </div>
        <div className="bg-gradient-to-br from-emerald-50/90 to-white border border-emerald-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-emerald-700">Receivable</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-emerald-800">
            {formatINR(totals.receivable)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-orange-50/90 to-white border border-orange-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-[#C2410C]">Payable</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-[#9A3412]">
            {formatINR(totals.payable)}
          </p>
        </div>
      </div>

      {/* Linked Party Carryover Banner */}
      {linkedBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-emerald-950">
                Linked Party Khata: {linkedBanner.partyName}
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">{linkedBanner.summary}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(() => {
              const matched = partyBalances.find(
                (pb) =>
                  pb.party.name.trim().toLowerCase() ===
                  linkedBanner.partyName.trim().toLowerCase()
              );
              return matched ? (
                <button
                  type="button"
                  onClick={() => setLedgerTarget(matched)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#7C3AED] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Open Khata Ledger</span>
                </button>
              ) : null;
            })()}
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setLinkedBanner(null);
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Show All Parties</span>
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white/95 border border-indigo-200/80 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row gap-3 shadow-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-indigo-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search party name, phone, or address..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50/90 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-indigo-50/90 border border-indigo-200/70 rounded-xl shrink-0 overflow-x-auto">
          {(['All', 'Supplier', 'Buyer', 'Both'] as TypeFilter[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTypeFilter(mode)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                typeFilter === mode
                  ? 'bg-gradient-to-r from-[#4338CA] to-[#7C3AED] text-white shadow-xs'
                  : 'text-slate-600 hover:text-indigo-900'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Party List */}
      {filtered.length === 0 ? (
        <div className="bg-white/95 border border-indigo-200/80 rounded-2xl px-6 py-12 text-center shadow-xs">
          <p className="text-base font-bold text-slate-900">
            {partyBalances.length === 0 ? 'No parties added yet' : 'No matching parties'}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {partyBalances.length === 0
              ? 'Save your regular suppliers and buyers to auto-fill entries and monitor balances.'
              : 'Try adjusting your search or party type filter.'}
          </p>
          {partyBalances.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-4 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#7C3AED] text-white text-sm font-semibold hover:from-[#3730A3] hover:to-[#6D28D9] cursor-pointer"
            >
              + Add First Party
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((pb) => {
            const { party } = pb;
            const initials = party.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() || '')
              .join('');
            const avatarGradient =
              party.type === 'Supplier'
                ? 'bg-gradient-to-br from-[#1D4ED8] to-[#0284C7] text-white'
                : party.type === 'Buyer'
                ? 'bg-gradient-to-br from-[#047857] to-[#0D9488] text-white'
                : 'bg-gradient-to-br from-[#4338CA] to-[#7C3AED] text-white';
            const typeColor =
              party.type === 'Supplier'
                ? 'text-blue-700'
                : party.type === 'Buyer'
                ? 'text-emerald-700'
                : 'text-violet-700';

            return (
              <div
                key={party.rowNumber}
                className="bg-white/95 border border-slate-200/90 hover:border-indigo-300 rounded-2xl p-4 sm:p-5 transition-colors shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center font-display font-extrabold text-sm shrink-0 shadow-xs ${avatarGradient}`}
                      aria-hidden="true"
                    >
                      {initials || 'P'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className={`font-bold ${typeColor}`}>{party.type}</span>
                        {party.creditLimit > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">
                              Limit {formatINR(party.creditLimit)}
                            </span>
                          </>
                        )}
                        {pb.isOverCreditLimit && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-bold text-rose-700">Over Credit Limit</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                        {party.name}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        {party.phone && (
                          <a
                            href={`tel:${party.phone}`}
                            className="inline-flex items-center gap-1 font-mono-num text-indigo-700 font-semibold hover:underline"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{party.phone}</span>
                          </a>
                        )}
                        {party.address && <span className="truncate">{party.address}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {party.type === 'Supplier' && (
                      <>
                        <p className="text-xs font-medium text-slate-500">Payable</p>
                        <p
                          className={`text-base sm:text-lg font-extrabold font-mono-num ${
                            pb.payableBalance > 0 ? 'text-[#C2410C]' : 'text-emerald-700'
                          }`}
                        >
                          {formatINR(pb.payableBalance)}
                        </p>
                      </>
                    )}
                    {party.type === 'Buyer' && (
                      <>
                        <p className="text-xs font-medium text-slate-500">Receivable</p>
                        <p
                          className={`text-base sm:text-lg font-extrabold font-mono-num ${
                            pb.receivableBalance > 0 ? 'text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          {formatINR(pb.receivableBalance)}
                        </p>
                      </>
                    )}
                    {party.type === 'Both' && (
                      <div className="space-y-0.5">
                        <p className="text-xs font-mono-num text-emerald-700 font-bold">
                          Rec: {formatINR(pb.receivableBalance)}
                        </p>
                        <p className="text-xs font-mono-num text-[#C2410C] font-bold">
                          Pay: {formatINR(pb.payableBalance)}
                        </p>
                      </div>
                    )}
                    <p className="text-xs text-slate-500 mt-0.5">
                      {pb.purchaseCount + pb.saleCount} entries
                    </p>
                  </div>
                </div>

                <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setLedgerTarget(pb)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#7C3AED] hover:from-[#3730A3] hover:to-[#6D28D9] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>View Ledger</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(pb)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-indigo-50/80 border border-indigo-200 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(party)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-50/80 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Party Modal */}
      <FormModal
        isOpen={modalOpen}
        title={editing ? 'Edit Party' : 'Add Party'}
        subtitle="Balance is calculated automatically from Purchases & Sales"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-stone-800 mb-1.5">Party Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sharma Metal Traders"
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-800 mb-1.5">Party Type</label>
            <div className="grid grid-cols-3 gap-2">
              {(['Supplier', 'Buyer', 'Both'] as PartyType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`min-h-[46px] px-3 py-2.5 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                    type === t
                      ? 'bg-gradient-to-r from-[#4338CA] to-[#7C3AED] border-indigo-600 text-white shadow-xs'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-indigo-50/60'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Phone</label>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Credit Limit (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="0"
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-800 mb-1.5">Address</label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="City, market, or shop address"
              className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
            />
          </div>

          {formError && (
            <p role="alert" className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[48px] px-4 py-3 rounded-xl border border-stone-300 bg-white text-stone-800 font-semibold text-sm hover:bg-stone-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#7C3AED] hover:from-[#3730A3] hover:to-[#6D28D9] text-white font-semibold text-sm disabled:opacity-60 cursor-pointer shadow-xs"
            >
              {saving ? 'Saving...' : editing ? 'Update Party' : 'Save Party'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Party Ledger Modal */}
      <FormModal
        isOpen={Boolean(ledgerTarget)}
        title={ledgerTarget ? `${ledgerTarget.party.name} — Ledger` : 'Party Ledger'}
        subtitle={
          ledgerTarget
            ? `${ledgerTarget.party.type}${ledgerTarget.party.phone ? ` · ${ledgerTarget.party.phone}` : ''}`
            : ''
        }
        onClose={() => setLedgerTarget(null)}
      >
        {ledgerTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-stone-50 border border-stone-200 rounded-xl p-4">
              <div>
                <p className="text-xs text-stone-500">Total Receivable</p>
                <p className="mt-0.5 text-lg font-bold font-mono-num text-emerald-800">
                  {formatINR(ledgerTarget.receivableBalance)}
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Total Payable</p>
                <p className="mt-0.5 text-lg font-bold font-mono-num text-[#9A3412]">
                  {formatINR(ledgerTarget.payableBalance)}
                </p>
              </div>
            </div>

            {ledgerEntries.length === 0 ? (
              <p className="text-sm text-stone-500 text-center py-6">
                No purchases or sales matched to "{ledgerTarget.party.name}" yet.
              </p>
            ) : (
              <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl overflow-hidden">
                {ledgerEntries.map((entry) => (
                  <div key={entry.id} className="p-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-stone-500 font-mono-num">
                        {formatDisplayDate(entry.date)} ·{' '}
                        <span className="font-semibold text-stone-800">{entry.kind}</span>
                      </p>
                      <p className="text-sm font-semibold text-stone-900 mt-0.5 truncate">
                        {entry.material} ({formatKg(entry.weightKg)})
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold font-mono-num text-stone-900">
                        {formatINR(entry.total)}
                      </p>
                      <p
                        className={`text-xs font-mono-num ${
                          entry.balance > 0 ? 'text-[#9A3412] font-semibold' : 'text-emerald-700'
                        }`}
                      >
                        {entry.balance > 0 ? `Bal ${formatINR(entry.balance)}` : 'Settled'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </FormModal>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Party?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.name}" (${deleteTarget.type}) from your Parties list? Existing purchases/sales remain intact.`
            : ''
        }
        deleting={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
