import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Plus,
  Search,
  Download,
  IndianRupee,
  Users,
  Wallet,
  Clock,
  Pencil,
  Trash2,
  FileText,
  MessageCircle,
  ShieldCheck,
  CheckCircle2,
  HandCoins,
  Calendar,
  Building2,
  Phone,
  CreditCard,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import { EMPLOYEE_DEPARTMENTS, EMPLOYEE_ROLES } from '../config';
import {
  AppSettings,
  EmployeeRecord,
  EmployeeStatus,
  PaymentMode,
  SalaryEntryType,
  SalaryPayType,
  SalaryRecord,
  StoredPaymentProof,
} from '../types';
import {
  formatDisplayDate,
  formatINR,
  getTodayISO,
  round2,
  toNumber,
} from '../utils/formatters';
import {
  buildWhatsAppSalarySlipUrl,
  downloadSalarySlipPdf,
} from '../utils/pdfGenerator';
import {
  generateCashVoucherNumber,
  generateProofId,
  getPaymentProof,
  savePaymentProof,
} from '../services/proofStore';
import { FormModal } from '../components/FormModal';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { PaymentProofDraft, PaymentProofInput } from '../components/PaymentProofInput';
import { PaymentProofModal } from '../components/PaymentProofModal';

export interface EmployeeFormInput {
  employeeId: string;
  name: string;
  role: string;
  department: string;
  phone: string;
  joiningDate: string;
  payType: SalaryPayType;
  basicRate: number;
  hraAllowance: number;
  foodTravelAllowance: number;
  overtimeRatePerHr: number;
  pfEsiDeduction: number;
  advanceBalance: number;
  bankOrUpi: string;
  status: EmployeeStatus;
}

export interface SalaryPayoutFormInput {
  date: string;
  salaryMonth: string;
  entryType: SalaryEntryType;
  employeeId: string;
  employeeName: string;
  role: string;
  payType: SalaryPayType;
  unitsWorked: number;
  workingDays: number;
  overtimeHours: number;
  grossEarned: number;
  bonus: number;
  advanceDeducted: number;
  otherDeduction: number;
  netPayable: number;
  paidAmount: number;
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
  notes: string;
  recordInExpenses: boolean;
}

interface PayrollScreenProps {
  employees: EmployeeRecord[];
  salaryLedger: SalaryRecord[];
  settings: AppSettings;
  saving: boolean;
  autoOpenPayout?: boolean;
  onAutoOpenHandled?: () => void;
  onNotify?: (type: 'success' | 'error' | 'info', msg: string) => void;
  onAddEmployee: (input: EmployeeFormInput) => Promise<boolean>;
  onUpdateEmployee: (rowNumber: number, input: EmployeeFormInput) => Promise<boolean>;
  onDeleteEmployee: (rowNumber: number) => Promise<boolean>;
  onAddSalaryPayout: (
    input: SalaryPayoutFormInput,
    employee: EmployeeRecord | undefined
  ) => Promise<boolean>;
  onDeleteSalaryRecord: (rowNumber: number) => Promise<boolean>;
}

type PayrollView = 'structure' | 'monthly' | 'ledger';

function getCurrentMonthISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthShort(ym: string): string {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym || '—';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

function estimateMonthlyStructure(emp: EmployeeRecord): {
  grossMonthly: number;
  netMonthly: number;
  baseLabel: string;
} {
  const allowances = emp.hraAllowance + emp.foodTravelAllowance;
  if (emp.payType === 'Daily Wage') {
    const gross = round2(emp.basicRate * 26 + allowances);
    return {
      grossMonthly: gross,
      netMonthly: round2(Math.max(0, gross - emp.pfEsiDeduction)),
      baseLabel: `${formatINR(emp.basicRate)} / day`,
    };
  }
  if (emp.payType === 'Per-Kg Piece Rate') {
    // Estimate based on 1,000 kg monthly sorting/stripping output for budgeting reference
    const gross = round2(emp.basicRate * 1000 + allowances);
    return {
      grossMonthly: gross,
      netMonthly: round2(Math.max(0, gross - emp.pfEsiDeduction)),
      baseLabel: `${formatINR(emp.basicRate)} / kg`,
    };
  }
  const gross = round2(emp.basicRate + allowances);
  return {
    grossMonthly: gross,
    netMonthly: round2(Math.max(0, gross - emp.pfEsiDeduction)),
    baseLabel: `${formatINR(emp.basicRate)} / mo`,
  };
}

function generateNextEmployeeId(employees: EmployeeRecord[]): string {
  let maxNum = 0;
  for (const e of employees) {
    const match = e.employeeId.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `APT-EMP-${String(maxNum + 1).padStart(3, '0')}`;
}

export const PayrollScreen: React.FC<PayrollScreenProps> = ({
  employees,
  salaryLedger,
  settings,
  saving,
  autoOpenPayout,
  onAutoOpenHandled,
  onNotify,
  onAddEmployee,
  onUpdateEmployee,
  onDeleteEmployee,
  onAddSalaryPayout,
  onDeleteSalaryRecord,
}) => {
  const [view, setView] = useState<PayrollView>('structure');
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthISO());
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [payTypeFilter, setPayTypeFilter] = useState<'ALL' | SalaryPayType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EmployeeStatus>('ALL');
  const [entryTypeFilter, setEntryTypeFilter] = useState<'ALL' | SalaryEntryType>('ALL');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Employee Structure Modal State
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeRecord | null>(null);
  const [deleteEmpTarget, setDeleteEmpTarget] = useState<EmployeeRecord | null>(null);
  const [empId, setEmpId] = useState('');
  const [empName, setEmpName] = useState('');
  const [empRole, setEmpRole] = useState('Furnace Operator');
  const [empDept, setEmpDept] = useState('Smelting & Recovery');
  const [empPhone, setEmpPhone] = useState('');
  const [empJoiningDate, setEmpJoiningDate] = useState(getTodayISO());
  const [empPayType, setEmpPayType] = useState<SalaryPayType>('Monthly');
  const [empBasicRate, setEmpBasicRate] = useState('');
  const [empHra, setEmpHra] = useState('0');
  const [empFoodTravel, setEmpFoodTravel] = useState('0');
  const [empOtRate, setEmpOtRate] = useState('100');
  const [empPfEsi, setEmpPfEsi] = useState('0');
  const [empAdvance, setEmpAdvance] = useState('0');
  const [empBankUpi, setEmpBankUpi] = useState('');
  const [empStatus, setEmpStatus] = useState<EmployeeStatus>('Active');
  const [empFormError, setEmpFormError] = useState('');

  // Salary / Advance Payout Modal State
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [deleteSalaryTarget, setDeleteSalaryTarget] = useState<SalaryRecord | null>(null);
  const [pDate, setPDate] = useState(getTodayISO());
  const [pMonth, setPMonth] = useState(getCurrentMonthISO());
  const [pEntryType, setPEntryType] = useState<SalaryEntryType>('Salary Payout');
  const [pEmployeeId, setPEmployeeId] = useState('');
  const [pUnitsWorked, setPUnitsWorked] = useState('26');
  const [pWorkingDays, setPWorkingDays] = useState('26');
  const [pOtHours, setPOtHours] = useState('0');
  const [pBonus, setPBonus] = useState('0');
  const [pAdvanceDeducted, setPAdvanceDeducted] = useState('0');
  const [pOtherDeduction, setPOtherDeduction] = useState('0');
  const [pDirectAmount, setPDirectAmount] = useState(''); // For Advance or Bonus only
  const [pPaidAmount, setPPaidAmount] = useState('');
  const [pPaidTouched, setPPaidTouched] = useState(false);
  const [pNotes, setPNotes] = useState('');
  const [pRecordInExpenses, setPRecordInExpenses] = useState(true);
  const [pError, setPError] = useState('');
  const [proofDraft, setProofDraft] = useState<PaymentProofDraft>({
    mode: 'UPI',
    referenceNo: '',
    proofType: 'screenshot',
    imageDataUrl: '',
    signerName: '',
  });

  // Payment Proof Viewer Modal State
  const [viewingProof, setViewingProof] = useState<{
    proof: StoredPaymentProof;
    label: string;
    phone?: string;
  } | null>(null);

  const employeeById = useMemo(() => {
    const map = new Map<string, EmployeeRecord>();
    employees.forEach((e) => map.set(e.employeeId.trim().toLowerCase(), e));
    return map;
  }, [employees]);

  const departments = useMemo(() => {
    const set = new Set<string>(EMPLOYEE_DEPARTMENTS);
    employees.forEach((e) => e.department && set.add(e.department));
    return Array.from(set);
  }, [employees]);

  const openAddEmployeeModal = () => {
    setEditingEmp(null);
    setEmpId(generateNextEmployeeId(employees));
    setEmpName('');
    setEmpRole('Furnace Operator');
    setEmpDept('Smelting & Recovery');
    setEmpPhone('');
    setEmpJoiningDate(getTodayISO());
    setEmpPayType('Monthly');
    setEmpBasicRate('');
    setEmpHra('0');
    setEmpFoodTravel('0');
    setEmpOtRate('100');
    setEmpPfEsi('0');
    setEmpAdvance('0');
    setEmpBankUpi('');
    setEmpStatus('Active');
    setEmpFormError('');
    setEmpModalOpen(true);
  };

  const openEditEmployeeModal = (emp: EmployeeRecord) => {
    setEditingEmp(emp);
    setEmpId(emp.employeeId);
    setEmpName(emp.name);
    setEmpRole(emp.role);
    setEmpDept(emp.department);
    setEmpPhone(emp.phone);
    setEmpJoiningDate(emp.joiningDate || getTodayISO());
    setEmpPayType(emp.payType);
    setEmpBasicRate(String(emp.basicRate));
    setEmpHra(String(emp.hraAllowance));
    setEmpFoodTravel(String(emp.foodTravelAllowance));
    setEmpOtRate(String(emp.overtimeRatePerHr));
    setEmpPfEsi(String(emp.pfEsiDeduction));
    setEmpAdvance(String(emp.advanceBalance));
    setEmpBankUpi(emp.bankOrUpi);
    setEmpStatus(emp.status);
    setEmpFormError('');
    setEmpModalOpen(true);
  };

  const openPayoutModal = (
    employee?: EmployeeRecord,
    entryType: SalaryEntryType = 'Salary Payout'
  ) => {
    const targetEmp =
      employee || employees.find((e) => e.status === 'Active') || employees[0];
    setPDate(getTodayISO());
    setPMonth(selectedMonth);
    setPEntryType(entryType);
    setPEmployeeId(targetEmp?.employeeId || '');
    setPWorkingDays('26');
    setPUnitsWorked(
      targetEmp?.payType === 'Per-Kg Piece Rate' ? '800' : '26'
    );
    setPOtHours('0');
    setPBonus('0');
    setPAdvanceDeducted(
      entryType === 'Salary Payout' && targetEmp && targetEmp.advanceBalance > 0
        ? String(Math.min(targetEmp.advanceBalance, 2000))
        : '0'
    );
    setPOtherDeduction(
      entryType === 'Salary Payout' && targetEmp ? String(targetEmp.pfEsiDeduction) : '0'
    );
    setPDirectAmount('');
    setPPaidTouched(false);
    setPPaidAmount('');
    setPNotes('');
    setPRecordInExpenses(true);
    setPError('');
    const preferCash = targetEmp?.bankOrUpi.toLowerCase().includes('cash');
    setProofDraft({
      mode: preferCash ? 'Cash' : 'UPI',
      referenceNo: preferCash ? generateCashVoucherNumber() : '',
      proofType: preferCash ? 'cash_signature' : 'screenshot',
      imageDataUrl: '',
      signerName: targetEmp?.name || '',
    });
    setPayoutModalOpen(true);
  };

  useEffect(() => {
    if (autoOpenPayout) {
      openPayoutModal(undefined, 'Salary Payout');
      onAutoOpenHandled?.();
    }
  }, [autoOpenPayout]);

  // Selected employee in payout modal
  const selectedPayoutEmp = useMemo(
    () => employees.find((e) => e.employeeId === pEmployeeId),
    [employees, pEmployeeId]
  );

  // When user switches employee inside the payout modal, sync defaults
  const handlePayoutEmployeeChange = (nextEmpId: string) => {
    setPEmployeeId(nextEmpId);
    const emp = employees.find((e) => e.employeeId === nextEmpId);
    if (!emp) return;
    setPUnitsWorked(emp.payType === 'Per-Kg Piece Rate' ? '800' : '26');
    setPOtherDeduction(pEntryType === 'Salary Payout' ? String(emp.pfEsiDeduction) : '0');
    setPAdvanceDeducted(
      pEntryType === 'Salary Payout' && emp.advanceBalance > 0
        ? String(Math.min(emp.advanceBalance, 2000))
        : '0'
    );
    setPPaidTouched(false);
    setProofDraft((prev) => ({ ...prev, signerName: emp.name }));
  };

  // Live Salary Calculation Preview inside Payout Modal
  const payoutCalc = useMemo(() => {
    if (pEntryType === 'Advance' || pEntryType === 'Bonus') {
      const amt = round2(Math.max(0, toNumber(pDirectAmount)));
      return {
        basePay: 0,
        allowances: 0,
        otPay: 0,
        grossEarned: pEntryType === 'Bonus' ? amt : 0,
        bonus: pEntryType === 'Bonus' ? amt : 0,
        advanceDeducted: 0,
        otherDeduction: 0,
        netPayable: amt,
      };
    }

    if (!selectedPayoutEmp) {
      return {
        basePay: 0,
        allowances: 0,
        otPay: 0,
        grossEarned: 0,
        bonus: 0,
        advanceDeducted: 0,
        otherDeduction: 0,
        netPayable: 0,
      };
    }

    const units = Math.max(0, toNumber(pUnitsWorked));
    const workingDays = Math.max(1, toNumber(pWorkingDays) || 26);
    const otHrs = Math.max(0, toNumber(pOtHours));
    const bonus = Math.max(0, toNumber(pBonus));
    const advDed = Math.max(0, toNumber(pAdvanceDeducted));
    const otherDed = Math.max(0, toNumber(pOtherDeduction));

    let basePay = 0;
    if (selectedPayoutEmp.payType === 'Monthly') {
      basePay = round2((selectedPayoutEmp.basicRate / workingDays) * units);
    } else {
      // Daily Wage or Per-Kg Piece Rate
      basePay = round2(selectedPayoutEmp.basicRate * units);
    }

    const allowances = round2(
      selectedPayoutEmp.hraAllowance + selectedPayoutEmp.foodTravelAllowance
    );
    const otPay = round2(otHrs * selectedPayoutEmp.overtimeRatePerHr);
    const grossEarned = round2(basePay + allowances + otPay);
    const netPayable = round2(Math.max(0, grossEarned + bonus - advDed - otherDed));

    return {
      basePay,
      allowances,
      otPay,
      grossEarned,
      bonus: round2(bonus),
      advanceDeducted: round2(advDed),
      otherDeduction: round2(otherDed),
      netPayable,
    };
  }, [
    pEntryType,
    pDirectAmount,
    selectedPayoutEmp,
    pUnitsWorked,
    pWorkingDays,
    pOtHours,
    pBonus,
    pAdvanceDeducted,
    pOtherDeduction,
  ]);

  const effectivePaidAmount = pPaidTouched
    ? round2(Math.max(0, toNumber(pPaidAmount)))
    : payoutCalc.netPayable;

  // Live Employee Structure preview inside Add/Edit Employee Modal
  const empStructurePreview = useMemo(() => {
    const basic = Math.max(0, toNumber(empBasicRate));
    const hra = Math.max(0, toNumber(empHra));
    const food = Math.max(0, toNumber(empFoodTravel));
    const pf = Math.max(0, toNumber(empPfEsi));
    const baseMonthly =
      empPayType === 'Monthly'
        ? basic
        : empPayType === 'Daily Wage'
        ? round2(basic * 26)
        : round2(basic * 1000);
    const gross = round2(baseMonthly + hra + food);
    const net = round2(Math.max(0, gross - pf));
    return { baseMonthly, allowances: round2(hra + food), gross, net };
  }, [empPayType, empBasicRate, empHra, empFoodTravel, empPfEsi]);

  // Top-level KPIs
  const kpis = useMemo(() => {
    const activeEmployees = employees.filter((e) => e.status === 'Active');
    const monthlyCount = activeEmployees.filter((e) => e.payType === 'Monthly').length;
    const dailyCount = activeEmployees.filter((e) => e.payType === 'Daily Wage').length;
    const pieceCount = activeEmployees.filter((e) => e.payType === 'Per-Kg Piece Rate').length;

    const estMonthlyLiability = round2(
      activeEmployees.reduce((sum, e) => sum + estimateMonthlyStructure(e).netMonthly, 0)
    );

    const monthEntries = salaryLedger.filter((r) => r.salaryMonth === selectedMonth);
    const paidThisMonth = round2(monthEntries.reduce((sum, r) => sum + r.paidAmount, 0));
    const salarySlipsThisMonth = monthEntries.filter((r) => r.entryType === 'Salary Payout').length;

    const totalAdvanceBalance = round2(
      employees.reduce((sum, e) => sum + Math.max(0, e.advanceBalance), 0)
    );
    const workersWithAdvance = employees.filter((e) => e.advanceBalance > 0).length;

    return {
      activeCount: activeEmployees.length,
      totalCount: employees.length,
      monthlyCount,
      dailyCount,
      pieceCount,
      estMonthlyLiability,
      paidThisMonth,
      salarySlipsThisMonth,
      totalAdvanceBalance,
      workersWithAdvance,
    };
  }, [employees, salaryLedger, selectedMonth]);

  // Filtered Staff Directory
  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (deptFilter !== 'ALL' && emp.department !== deptFilter) return false;
      if (payTypeFilter !== 'ALL' && emp.payType !== payTypeFilter) return false;
      if (statusFilter !== 'ALL' && emp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.employeeId.toLowerCase().includes(q) ||
        emp.role.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.phone.toLowerCase().includes(q)
      );
    });
  }, [employees, search, deptFilter, payTypeFilter, statusFilter]);

  // Monthly Payroll Status per active employee
  const monthlyPayrollRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter((e) => e.status !== 'Inactive')
      .filter((e) => {
        if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
        if (payTypeFilter !== 'ALL' && e.payType !== payTypeFilter) return false;
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          e.employeeId.toLowerCase().includes(q) ||
          e.role.toLowerCase().includes(q)
        );
      })
      .map((emp) => {
        const monthRecords = salaryLedger.filter(
          (r) =>
            r.salaryMonth === selectedMonth &&
            r.employeeId.trim().toLowerCase() === emp.employeeId.trim().toLowerCase()
        );
        const salarySlips = monthRecords.filter((r) => r.entryType === 'Salary Payout');
        const advancesGiven = round2(
          monthRecords
            .filter((r) => r.entryType === 'Advance')
            .reduce((s, r) => s + r.paidAmount, 0)
        );
        const netPayableTotal = round2(salarySlips.reduce((s, r) => s + r.netPayable, 0));
        const paidTotal = round2(salarySlips.reduce((s, r) => s + r.paidAmount, 0));
        const pending = round2(Math.max(0, netPayableTotal - paidTotal));
        const latestSlip = salarySlips[salarySlips.length - 1];
        const status: 'Paid' | 'Partial' | 'Due' =
          salarySlips.length === 0 ? 'Due' : pending > 1 ? 'Partial' : 'Paid';
        return {
          emp,
          structure: estimateMonthlyStructure(emp),
          salarySlips,
          latestSlip,
          advancesGiven,
          netPayableTotal,
          paidTotal,
          pending,
          status,
        };
      });
  }, [employees, salaryLedger, selectedMonth, search, deptFilter, payTypeFilter]);

  // Filtered Salary Ledger
  const filteredLedger = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...salaryLedger]
      .filter((rec) => {
        if (entryTypeFilter !== 'ALL' && rec.entryType !== entryTypeFilter) return false;
        if (payTypeFilter !== 'ALL' && rec.payType !== payTypeFilter) return false;
        if (!q) return true;
        return (
          rec.employeeName.toLowerCase().includes(q) ||
          rec.employeeId.toLowerCase().includes(q) ||
          rec.role.toLowerCase().includes(q) ||
          rec.salaryMonth.toLowerCase().includes(q) ||
          rec.paymentRef.toLowerCase().includes(q) ||
          rec.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber);
  }, [salaryLedger, search, entryTypeFilter, payTypeFilter]);

  const hasFilters =
    Boolean(search.trim()) ||
    deptFilter !== 'ALL' ||
    payTypeFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    entryTypeFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearch('');
    setDeptFilter('ALL');
    setPayTypeFilter('ALL');
    setStatusFilter('ALL');
    setEntryTypeFilter('ALL');
  };

  const handleEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpFormError('');

    const cleanName = empName.trim();
    const cleanId = empId.trim();
    const basic = round2(toNumber(empBasicRate));

    if (!cleanId) {
      setEmpFormError('Employee ID is required.');
      return;
    }
    if (!cleanName) {
      setEmpFormError('Employee / Worker name is required.');
      return;
    }
    if (basic <= 0) {
      setEmpFormError(
        empPayType === 'Monthly'
          ? 'Enter a valid monthly basic salary (> 0).'
          : empPayType === 'Daily Wage'
          ? 'Enter a valid daily wage rate (> 0).'
          : 'Enter a valid per-kg rate (> 0).'
      );
      return;
    }

    const payload: EmployeeFormInput = {
      employeeId: cleanId,
      name: cleanName,
      role: empRole.trim() || 'Yard Helper / Labour',
      department: empDept.trim() || 'Yard & Logistics',
      phone: empPhone.trim(),
      joiningDate: empJoiningDate || getTodayISO(),
      payType: empPayType,
      basicRate: basic,
      hraAllowance: round2(Math.max(0, toNumber(empHra))),
      foodTravelAllowance: round2(Math.max(0, toNumber(empFoodTravel))),
      overtimeRatePerHr: round2(Math.max(0, toNumber(empOtRate))),
      pfEsiDeduction: round2(Math.max(0, toNumber(empPfEsi))),
      advanceBalance: round2(Math.max(0, toNumber(empAdvance))),
      bankOrUpi: empBankUpi.trim(),
      status: empStatus,
    };

    const ok = editingEmp
      ? await onUpdateEmployee(editingEmp.rowNumber, payload)
      : await onAddEmployee(payload);
    if (ok) {
      setEmpModalOpen(false);
    }
  };

  const handlePayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPError('');

    if (!selectedPayoutEmp) {
      setPError('Please select an employee or worker.');
      return;
    }

    if (pEntryType !== 'Salary Payout' && payoutCalc.netPayable <= 0) {
      setPError(`Please enter a valid ${pEntryType.toLowerCase()} amount (> 0).`);
      return;
    }

    if (pEntryType === 'Salary Payout' && toNumber(pUnitsWorked) <= 0) {
      setPError(
        selectedPayoutEmp.payType === 'Per-Kg Piece Rate'
          ? 'Enter kilograms processed (> 0).'
          : 'Enter present days (> 0).'
      );
      return;
    }

    let finalProofId = '';
    const finalPaymentRef =
      proofDraft.referenceNo.trim() ||
      (proofDraft.mode === 'Cash' ? generateCashVoucherNumber() : '');

    if (effectivePaidAmount > 0) {
      if (!finalPaymentRef) {
        setPError(
          `Enter a ${
            proofDraft.mode === 'UPI'
              ? 'UPI Transaction ID / UTR'
              : proofDraft.mode === 'Bank Transfer'
              ? 'Bank UTR / Reference #'
              : proofDraft.mode === 'Cheque'
              ? 'Cheque Number'
              : 'Cash Voucher Number'
          } for payment proof.`
        );
        return;
      }
      if (!proofDraft.imageDataUrl) {
        setPError(
          proofDraft.mode === 'Cash'
            ? 'Please capture worker signature or cash handover photo as proof.'
            : `Please upload ${proofDraft.mode} payment screenshot / photo as proof.`
        );
        return;
      }

      finalProofId = generateProofId(proofDraft.mode);
      savePaymentProof({
        id: finalProofId,
        mode: proofDraft.mode,
        proofType: proofDraft.proofType,
        referenceNo: finalPaymentRef,
        partyName: `${selectedPayoutEmp.name} (${selectedPayoutEmp.employeeId})`,
        amount: effectivePaidAmount,
        date: pDate,
        counterpartyLabel: `${pEntryType} · ${formatMonthShort(pMonth)}`,
        notes: pNotes.trim(),
        imageDataUrl: proofDraft.imageDataUrl,
        createdAt: new Date().toISOString(),
      });
    }

    const payload: SalaryPayoutFormInput = {
      date: pDate || getTodayISO(),
      salaryMonth: pMonth || getCurrentMonthISO(),
      entryType: pEntryType,
      employeeId: selectedPayoutEmp.employeeId,
      employeeName: selectedPayoutEmp.name,
      role: selectedPayoutEmp.role,
      payType: selectedPayoutEmp.payType,
      unitsWorked: pEntryType === 'Salary Payout' ? round2(Math.max(0, toNumber(pUnitsWorked))) : 0,
      workingDays: Math.max(1, round2(toNumber(pWorkingDays) || 26)),
      overtimeHours: pEntryType === 'Salary Payout' ? round2(Math.max(0, toNumber(pOtHours))) : 0,
      grossEarned: payoutCalc.grossEarned,
      bonus: payoutCalc.bonus,
      advanceDeducted: payoutCalc.advanceDeducted,
      otherDeduction: payoutCalc.otherDeduction,
      netPayable: payoutCalc.netPayable,
      paidAmount: effectivePaidAmount,
      paymentMode: effectivePaidAmount > 0 ? proofDraft.mode : 'Unpaid',
      paymentRef: effectivePaidAmount > 0 ? finalPaymentRef : '',
      proofId: finalProofId,
      notes: pNotes.trim(),
      recordInExpenses: pRecordInExpenses && effectivePaidAmount > 0,
    };

    const ok = await onAddSalaryPayout(payload, selectedPayoutEmp);
    if (ok) {
      setPayoutModalOpen(false);
    }
  };

  const handleOpenProof = (record: SalaryRecord) => {
    const stored = record.proofId ? getPaymentProof(record.proofId) : null;
    const emp = employeeById.get(record.employeeId.trim().toLowerCase());
    if (stored) {
      setViewingProof({
        proof: stored,
        label: `${record.entryType} · ${formatMonthShort(record.salaryMonth)}`,
        phone: emp?.phone,
      });
      return;
    }
    setViewingProof({
      proof: {
        id: record.proofId || `SAL-ROW-${record.rowNumber}`,
        mode: record.paymentMode === 'Unpaid' ? 'Cash' : record.paymentMode,
        proofType: record.paymentMode === 'Cash' ? 'cash_signature' : 'screenshot',
        referenceNo: record.paymentRef || 'Verified in Google Sheet',
        partyName: `${record.employeeName} (${record.employeeId})`,
        amount: record.paidAmount,
        date: record.date,
        counterpartyLabel: `${record.entryType} · ${formatMonthShort(record.salaryMonth)}`,
        notes: record.notes,
        imageDataUrl: '',
        createdAt: record.date,
      },
      label: `${record.entryType} · ${formatMonthShort(record.salaryMonth)}`,
      phone: emp?.phone,
    });
  };

  const handleExportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    if (view === 'structure') {
      const headers = [
        'Employee_ID',
        'Name',
        'Role',
        'Department',
        'Phone',
        'Joining_Date',
        'Pay_Type',
        'Basic_Rate',
        'HRA',
        'Food_Travel',
        'OT_Rate_Hr',
        'PF_ESI',
        'Est_Monthly_Net',
        'Advance_Balance',
        'Bank_UPI',
        'Status',
      ];
      const rows = filteredEmployees.map((e) => {
        const est = estimateMonthlyStructure(e);
        return [
          e.employeeId,
          e.name,
          e.role,
          e.department,
          e.phone,
          e.joiningDate,
          e.payType,
          e.basicRate,
          e.hraAllowance,
          e.foodTravelAllowance,
          e.overtimeRatePerHr,
          e.pfEsiDeduction,
          est.netMonthly,
          e.advanceBalance,
          e.bankOrUpi,
          e.status,
        ];
      });
      const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `APT-Salary-Structure-${getTodayISO()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.('success', 'Employee Salary Structure CSV exported');
      return;
    }

    const headers = [
      'Date',
      'Salary_Month',
      'Entry_Type',
      'Employee_ID',
      'Employee_Name',
      'Role',
      'Pay_Type',
      'Units_Worked',
      'Working_Days',
      'OT_Hours',
      'Gross_Earned',
      'Bonus',
      'Advance_Deducted',
      'Other_Deduction',
      'Net_Payable',
      'Paid_Amount',
      'Payment_Mode',
      'Payment_Ref',
      'Notes',
    ];
    const rows = filteredLedger.map((r) => [
      r.date,
      r.salaryMonth,
      r.entryType,
      r.employeeId,
      r.employeeName,
      r.role,
      r.payType,
      r.unitsWorked,
      r.workingDays,
      r.overtimeHours,
      r.grossEarned,
      r.bonus,
      r.advanceDeducted,
      r.otherDeduction,
      r.netPayable,
      r.paidAmount,
      r.paymentMode,
      r.paymentRef,
      r.notes,
    ]);
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `APT-Salary-Ledger-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('success', 'Salary Ledger CSV exported');
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Banner — Deep Midnight Indigo & Copper Payroll Theme */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#312E81] to-[#9A3412] text-white p-5 sm:p-6 shadow-md shadow-indigo-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 86% 18%, rgba(251, 191, 36, 0.55), transparent 44%), radial-gradient(circle at 12% 85%, rgba(99, 102, 241, 0.5), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Briefcase className="w-6 h-6 text-amber-200" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Employees &amp; Workers Salary Structure
              </h1>
              <p className="text-xs sm:text-sm text-indigo-100/90 mt-0.5">
                Define Monthly, Daily Wage &amp; Per-Kg rates, allowances, OT, advance khata &amp; verified payslips synced to Google Sheets
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={openAddEmployeeModal}
              className="col-span-2 sm:col-span-1 min-h-[46px] sm:min-h-[44px] px-4 py-2.5 rounded-xl bg-white text-[#312E81] hover:bg-indigo-50 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Worker / Structure</span>
            </button>
            <button
              type="button"
              onClick={() => openPayoutModal(undefined, 'Salary Payout')}
              disabled={employees.length === 0}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50"
            >
              <IndianRupee className="w-4 h-4 shrink-0" />
              <span>Pay Salary</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/14 hover:bg-white/22 border border-white/20 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4-Card Payroll KPI Strip (2x2 on mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white/95 border border-indigo-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">
              Active Staff
            </p>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-2xl font-extrabold font-mono-num text-indigo-950">
            {kpis.activeCount}{' '}
            <span className="text-xs font-semibold text-slate-400">/ {kpis.totalCount}</span>
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            {kpis.monthlyCount} Mo · {kpis.dailyCount} Daily · {kpis.pieceCount} Kg
          </p>
        </div>

        <div className="bg-white/95 border border-orange-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">
              Monthly Payroll Est.
            </p>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-orange-100 text-[#C2410C] flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-2xl font-extrabold font-mono-num text-[#9A3412] truncate">
            {formatINR(kpis.estMonthlyLiability)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            Structured net take-home
          </p>
        </div>

        <div className="bg-white/95 border border-emerald-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">
              Paid ({formatMonthShort(selectedMonth)})
            </p>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-2xl font-extrabold font-mono-num text-emerald-800 truncate">
            {formatINR(kpis.paidThisMonth)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            {kpis.salarySlipsThisMonth} salary slip{kpis.salarySlipsThisMonth === 1 ? '' : 's'} settled
          </p>
        </div>

        <div className="bg-white/95 border border-amber-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">
              Advance Khata
            </p>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <HandCoins className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-2xl font-extrabold font-mono-num text-amber-900 truncate">
            {formatINR(kpis.totalAdvanceBalance)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            Recoverable from {kpis.workersWithAdvance} staff
          </p>
        </div>
      </div>

      {/* View Switcher & Compact Filters */}
      <section className="bg-white/95 border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 space-y-3 sm:space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="overflow-x-auto no-scrollbar max-w-full">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl whitespace-nowrap">
              <button
                type="button"
                onClick={() => setView('structure')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
                  view === 'structure'
                    ? 'bg-gradient-to-r from-[#312E81] to-[#4F46E5] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Salary Structure ({employees.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setView('monthly')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
                  view === 'monthly'
                    ? 'bg-gradient-to-r from-[#047857] to-[#0D9488] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Monthly Payroll</span>
              </button>
              <button
                type="button"
                onClick={() => setView('ledger')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
                  view === 'ledger'
                    ? 'bg-gradient-to-r from-[#C2410C] to-[#EA580C] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Payout Ledger ({salaryLedger.length})</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 shrink-0">
              <Calendar className="w-3.5 h-3.5 text-indigo-600" />
              <span className="hidden sm:inline">Payroll Month</span>
            </label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value || getCurrentMonthISO())}
              aria-label="Payroll Month"
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-mono-num font-semibold text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
            />
            {hasFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Search + Collapsible Mobile Filters */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
          <div className="col-span-2 flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search worker name, ID, role, phone..."
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              className={`sm:hidden min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                mobileFiltersOpen ||
                deptFilter !== 'ALL' ||
                payTypeFilter !== 'ALL' ||
                statusFilter !== 'ALL' ||
                entryTypeFilter !== 'ALL'
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                  : 'border-slate-300 bg-slate-50 text-slate-700'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Filters</span>
              {mobileFiltersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <select
            aria-label="Filter by Pay Type"
            value={payTypeFilter}
            onChange={(e) => setPayTypeFilter(e.target.value as 'ALL' | SalaryPayType)}
            className={`${
              mobileFiltersOpen ? 'block' : 'hidden'
            } sm:block col-span-2 sm:col-span-1 min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600`}
          >
            <option value="ALL">All Pay Types</option>
            <option value="Monthly">Monthly Salary</option>
            <option value="Daily Wage">Daily Wage</option>
            <option value="Per-Kg Piece Rate">Per-Kg Piece Rate</option>
          </select>

          {view !== 'ledger' ? (
            <select
              aria-label="Filter by Department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className={`${
                mobileFiltersOpen ? 'block' : 'hidden'
              } sm:block col-span-2 sm:col-span-1 min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600`}
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="Filter by Entry Type"
              value={entryTypeFilter}
              onChange={(e) => setEntryTypeFilter(e.target.value as 'ALL' | SalaryEntryType)}
              className={`${
                mobileFiltersOpen ? 'block' : 'hidden'
              } sm:block col-span-2 sm:col-span-1 min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600`}
            >
              <option value="ALL">All Entry Types</option>
              <option value="Salary Payout">Salary Payouts</option>
              <option value="Advance">Advances</option>
              <option value="Bonus">Bonuses</option>
            </select>
          )}

          {view === 'structure' && (
            <select
              aria-label="Filter by Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | EmployeeStatus)}
              className={`${
                mobileFiltersOpen ? 'block' : 'hidden'
              } sm:block col-span-2 sm:col-span-1 min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-600`}
            >
              <option value="ALL">All Statuses</option>
              <option value="Active">Active</option>
              <option value="On Leave">On Leave</option>
              <option value="Inactive">Inactive</option>
            </select>
          )}
        </div>
      </section>

      {/* VIEW 1: EMPLOYEE / WORKER SALARY STRUCTURE DIRECTORY */}
      {view === 'structure' && (
        <section className="space-y-4">
          {filteredEmployees.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
              <p className="text-base font-bold text-slate-900">No employees or workers found</p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Add your factory supervisors, furnace operators, sorters, loaders, and helpers with their salary rates, allowances, and overtime rules.
              </p>
              <button
                type="button"
                onClick={openAddEmployeeModal}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add First Worker</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredEmployees.map((emp) => {
                const est = estimateMonthlyStructure(emp);
                const statusColor =
                  emp.status === 'Active'
                    ? 'text-emerald-700'
                    : emp.status === 'On Leave'
                    ? 'text-amber-700'
                    : 'text-slate-500';
                return (
                  <article
                    key={`${emp.rowNumber}-${emp.employeeId}`}
                    className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-xs"
                  >
                    <div className="space-y-3">
                      {/* Header: Name + Role + Status (Zero-pill clean typography) */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-slate-900 truncate">
                              {emp.name}
                            </h3>
                            <span className="text-xs font-mono-num text-slate-500">
                              {emp.employeeId}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span className="font-semibold text-indigo-800">{emp.role}</span>
                            <span aria-hidden="true">·</span>
                            <span>{emp.department}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${statusColor}`}>{emp.status}</span>
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="text-[11px] font-semibold text-slate-500">{emp.payType}</p>
                          <p className="text-base sm:text-lg font-extrabold font-mono-num text-slate-900">
                            {est.baseLabel}
                          </p>
                        </div>
                      </div>

                      {/* Salary Structure Breakdown Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100">
                        <div>
                          <p className="text-[11px] text-slate-500">HRA / Room</p>
                          <p className="text-xs sm:text-sm font-bold font-mono-num text-slate-900">
                            {formatINR(emp.hraAllowance)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Food &amp; Travel</p>
                          <p className="text-xs sm:text-sm font-bold font-mono-num text-slate-900">
                            {formatINR(emp.foodTravelAllowance)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">OT Rate</p>
                          <p className="text-xs sm:text-sm font-bold font-mono-num text-slate-900">
                            {formatINR(emp.overtimeRatePerHr)}/hr
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">PF / ESI Ded.</p>
                          <p className="text-xs sm:text-sm font-bold font-mono-num text-rose-700">
                            {emp.pfEsiDeduction > 0 ? `−${formatINR(emp.pfEsiDeduction)}` : '₹0'}
                          </p>
                        </div>
                      </div>

                      {/* Monthly Package & Running Advance Khata */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
                        <div className="space-y-0.5">
                          <p className="text-slate-500">
                            Est. Monthly Net:{' '}
                            <strong className="font-mono-num text-emerald-800 text-sm">
                              {formatINR(est.netMonthly)}
                            </strong>
                          </p>
                          <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                            {emp.phone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="w-3 h-3 text-slate-400" />
                                {emp.phone}
                              </span>
                            )}
                            {emp.bankOrUpi && (
                              <span className="inline-flex items-center gap-1">
                                <CreditCard className="w-3 h-3 text-slate-400" />
                                {emp.bankOrUpi}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">Advance Khata</p>
                          <p
                            className={`text-sm font-extrabold font-mono-num ${
                              emp.advanceBalance > 0 ? 'text-amber-700' : 'text-slate-400'
                            }`}
                          >
                            {formatINR(emp.advanceBalance)}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Action Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                      <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                        <button
                          type="button"
                          onClick={() => openPayoutModal(emp, 'Salary Payout')}
                          className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span>Pay Salary</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openPayoutModal(emp, 'Advance')}
                          className="flex-1 sm:flex-initial min-h-[42px] px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <HandCoins className="w-3.5 h-3.5" />
                          <span>Advance</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditEmployeeModal(emp)}
                          aria-label={`Edit ${emp.name}`}
                          className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteEmpTarget(emp)}
                          aria-label={`Delete ${emp.name}`}
                          className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* VIEW 2: MONTHLY PAYROLL TRACKER */}
      {view === 'monthly' && (
        <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Payroll Sheet — {formatMonthShort(selectedMonth)}
              </h2>
              <p className="text-xs text-slate-500">
                Track who has been paid and settle pending salaries in one tap
              </p>
            </div>
            <p className="text-xs font-mono-num text-slate-600">
              Paid:{' '}
              <strong className="text-emerald-700">
                {monthlyPayrollRows.filter((r) => r.status === 'Paid').length}
              </strong>{' '}
              / {monthlyPayrollRows.length} active workers
            </p>
          </div>

          {monthlyPayrollRows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No active employees match your current filter.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                      <th className="py-3 px-4">Employee / Role</th>
                      <th className="py-3 px-3">Pay Structure</th>
                      <th className="py-3 px-3 text-right">Est. Monthly Net</th>
                      <th className="py-3 px-3 text-right">Advance Khata</th>
                      <th className="py-3 px-3 text-right">Paid ({formatMonthShort(selectedMonth)})</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {monthlyPayrollRows.map((row) => (
                      <tr key={row.emp.employeeId} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900">{row.emp.name}</p>
                          <p className="text-xs text-slate-500">
                            {row.emp.employeeId} · {row.emp.role}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="text-xs font-semibold text-slate-800">{row.emp.payType}</p>
                          <p className="text-xs font-mono-num text-slate-500">
                            {row.structure.baseLabel}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-800">
                          {formatINR(row.structure.netMonthly)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-amber-700">
                          {formatINR(row.emp.advanceBalance)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-emerald-700">
                          {row.paidTotal > 0 ? formatINR(row.paidTotal) : '—'}
                          {row.pending > 1 && (
                            <span className="block text-[11px] text-rose-700">
                              Due {formatINR(row.pending)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`text-xs font-bold ${
                              row.status === 'Paid'
                                ? 'text-emerald-700'
                                : row.status === 'Partial'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {row.latestSlip ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadSalarySlipPdf(row.latestSlip, row.emp, settings)
                                  }
                                  className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>Payslip</span>
                                </button>
                                <a
                                  href={buildWhatsAppSalarySlipUrl(
                                    row.latestSlip,
                                    row.emp,
                                    settings
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[36px] px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 inline-flex items-center gap-1"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>WhatsApp</span>
                                </a>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openPayoutModal(row.emp, 'Salary Payout')}
                                className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <IndianRupee className="w-3.5 h-3.5" />
                                <span>Pay Now</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {monthlyPayrollRows.map((row) => (
                  <div key={row.emp.employeeId} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{row.emp.name}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {row.emp.role} · {row.structure.baseLabel}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold shrink-0 ${
                          row.status === 'Paid'
                            ? 'text-emerald-700'
                            : row.status === 'Partial'
                            ? 'text-amber-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {row.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <p className="text-[11px] text-slate-500">Est. Net</p>
                        <p className="font-mono-num font-bold text-slate-900">
                          {formatINR(row.structure.netMonthly)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">Paid Now</p>
                        <p className="font-mono-num font-bold text-emerald-700">
                          {row.paidTotal > 0 ? formatINR(row.paidTotal) : '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-slate-500">Advance</p>
                        <p className="font-mono-num font-bold text-amber-700">
                          {formatINR(row.emp.advanceBalance)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {row.latestSlip ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              downloadSalarySlipPdf(row.latestSlip, row.emp, settings)
                            }
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Payslip PDF</span>
                          </button>
                          <a
                            href={buildWhatsAppSalarySlipUrl(row.latestSlip, row.emp, settings)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openPayoutModal(row.emp, 'Salary Payout')}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span>Pay {formatMonthShort(selectedMonth)} Salary</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* VIEW 3: FULL SALARY & ADVANCE PAYOUT LEDGER */}
      {view === 'ledger' && (
        <section className="space-y-3">
          {filteredLedger.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
              <p className="text-base font-bold text-slate-900">No salary payouts logged yet</p>
              <p className="text-sm text-slate-500">
                Record monthly salaries, daily wages, overtime, bonuses, or staff advances with Cash/UPI proof.
              </p>
              <button
                type="button"
                onClick={() => openPayoutModal(undefined, 'Salary Payout')}
                disabled={employees.length === 0}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <IndianRupee className="w-4 h-4" />
                <span>Process First Salary</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLedger.map((rec) => {
                const emp = employeeById.get(rec.employeeId.trim().toLowerCase());
                const pending = round2(Math.max(0, rec.netPayable - rec.paidAmount));
                const typeColor =
                  rec.entryType === 'Advance'
                    ? 'text-amber-700'
                    : rec.entryType === 'Bonus'
                    ? 'text-indigo-700'
                    : 'text-emerald-700';

                return (
                  <article
                    key={`${rec.rowNumber}-${rec.employeeId}-${rec.date}`}
                    className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900">
                            {rec.employeeName}
                          </h3>
                          <span className={`text-xs font-bold ${typeColor}`}>
                            · {rec.entryType}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {formatDisplayDate(rec.date)} · Month: {formatMonthShort(rec.salaryMonth)}{' '}
                          · {rec.role} ({rec.payType})
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-base sm:text-lg font-extrabold font-mono-num text-emerald-800">
                          {formatINR(rec.paidAmount)}
                        </p>
                        <p className="text-[11px] font-mono-num text-slate-500">
                          {rec.paymentMode}
                          {rec.paymentRef ? ` · ${rec.paymentRef}` : ''}
                        </p>
                      </div>
                    </div>

                    {rec.entryType === 'Salary Payout' && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2.5 border-t border-slate-100 text-xs">
                        <div>
                          <p className="text-[11px] text-slate-500">
                            {rec.payType === 'Per-Kg Piece Rate' ? 'Processed' : 'Attendance'}
                          </p>
                          <p className="font-mono-num font-bold text-slate-900">
                            {rec.payType === 'Per-Kg Piece Rate'
                              ? `${rec.unitsWorked} kg`
                              : `${rec.unitsWorked}/${rec.workingDays} d`}
                            {rec.overtimeHours > 0 ? ` + ${rec.overtimeHours}h OT` : ''}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Gross + Bonus</p>
                          <p className="font-mono-num font-bold text-slate-900">
                            {formatINR(rec.grossEarned + rec.bonus)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Adv. Deducted</p>
                          <p className="font-mono-num font-bold text-amber-700">
                            {rec.advanceDeducted > 0 ? `−${formatINR(rec.advanceDeducted)}` : '₹0'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">PF / Other Ded.</p>
                          <p className="font-mono-num font-bold text-rose-700">
                            {rec.otherDeduction > 0 ? `−${formatINR(rec.otherDeduction)}` : '₹0'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Net / Pending</p>
                          <p className="font-mono-num font-bold text-slate-900">
                            {formatINR(rec.netPayable)}
                            {pending > 1 && (
                              <span className="text-rose-700 ml-1">(Due {formatINR(pending)})</span>
                            )}
                          </p>
                        </div>
                      </div>
                    )}

                    {rec.notes && (
                      <p className="text-xs text-slate-600 pt-1">Note: {rec.notes}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => downloadSalarySlipPdf(rec, emp, settings)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-indigo-700" />
                          <span>Payslip PDF</span>
                        </button>
                        <a
                          href={buildWhatsAppSalarySlipUrl(rec, emp, settings)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 inline-flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                        {rec.paidAmount > 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpenProof(rec)}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-xs font-semibold text-sky-800 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>View Proof</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setDeleteSalaryTarget(rec)}
                        aria-label="Delete salary entry"
                        className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* MODAL 1: ADD / EDIT EMPLOYEE SALARY STRUCTURE */}
      <FormModal
        isOpen={empModalOpen}
        title={editingEmp ? `Edit Salary Structure · ${editingEmp.name}` : 'Add Employee / Worker & Salary Structure'}
        onClose={() => {
          if (!saving) setEmpModalOpen(false);
        }}
      >
        <form onSubmit={handleEmployeeSubmit} className="space-y-4">
          {empFormError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {empFormError}
            </div>
          )}

          {/* Profile Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Employee ID *
              </label>
              <input
                type="text"
                value={empId}
                onChange={(e) => setEmpId(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="e.g. Imran Ansari"
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Role / Designation *
              </label>
              <input
                type="text"
                list="apt-employee-roles"
                value={empRole}
                onChange={(e) => setEmpRole(e.target.value)}
                placeholder="Furnace Operator, Helper..."
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
              <datalist id="apt-employee-roles">
                {EMPLOYEE_ROLES.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Department
              </label>
              <input
                type="text"
                list="apt-employee-depts"
                value={empDept}
                onChange={(e) => setEmpDept(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
              <datalist id="apt-employee-depts">
                {EMPLOYEE_DEPARTMENTS.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Phone</label>
              <input
                type="tel"
                value={empPhone}
                onChange={(e) => setEmpPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Joining Date</label>
              <input
                type="date"
                value={empJoiningDate}
                onChange={(e) => setEmpJoiningDate(e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={empStatus}
                onChange={(e) => setEmpStatus(e.target.value as EmployeeStatus)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="On Leave">On Leave</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Salary Structure Pay Type Selector */}
          <div className="pt-2 border-t border-slate-100 space-y-3">
            <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>Salary &amp; Wage Structure</span>
            </p>

            <div className="grid grid-cols-3 gap-2">
              {(['Monthly', 'Daily Wage', 'Per-Kg Piece Rate'] as SalaryPayType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setEmpPayType(type)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    empPayType === type
                      ? 'bg-indigo-700 border-indigo-700 text-white shadow-xs'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {type === 'Per-Kg Piece Rate' ? 'Per-Kg Rate' : type}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {empPayType === 'Monthly'
                    ? 'Basic Salary (₹ / mo) *'
                    : empPayType === 'Daily Wage'
                    ? 'Daily Wage (₹ / day) *'
                    : 'Piece Rate (₹ / kg) *'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={empBasicRate}
                  onChange={(e) => setEmpBasicRate(e.target.value)}
                  placeholder={
                    empPayType === 'Monthly' ? '18000' : empPayType === 'Daily Wage' ? '650' : '18'
                  }
                  required
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm font-bold text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  HRA / Room (₹ / mo)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={empHra}
                  onChange={(e) => setEmpHra(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Food / Travel (₹ / mo)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={empFoodTravel}
                  onChange={(e) => setEmpFoodTravel(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Overtime (₹ / hr)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={empOtRate}
                  onChange={(e) => setEmpOtRate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PF / ESI Ded. (₹ / mo)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={empPfEsi}
                  onChange={(e) => setEmpPfEsi(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Advance Balance (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={empAdvance}
                  onChange={(e) => setEmpAdvance(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-amber-800 font-semibold focus:bg-white focus:border-indigo-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Worker UPI ID / Bank Details
              </label>
              <input
                type="text"
                value={empBankUpi}
                onChange={(e) => setEmpBankUpi(e.target.value)}
                placeholder="e.g. worker@okaxis or SBI A/C ending 4421"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none"
              />
            </div>

            {/* Live Package Summary */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[11px] text-slate-500">
                  {empPayType === 'Monthly'
                    ? 'Gross Monthly'
                    : empPayType === 'Daily Wage'
                    ? '26-Day Gross'
                    : '1000kg Est. Gross'}
                </p>
                <p className="text-sm font-extrabold font-mono-num text-slate-900">
                  {formatINR(empStructurePreview.gross)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Allowances</p>
                <p className="text-sm font-extrabold font-mono-num text-indigo-800">
                  +{formatINR(empStructurePreview.allowances)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Est. Take-Home</p>
                <p className="text-sm font-extrabold font-mono-num text-emerald-700">
                  {formatINR(empStructurePreview.net)}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEmpModalOpen(false)}
              disabled={saving}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#312E81] to-[#4F46E5] hover:from-[#1E1B4B] hover:to-[#4338CA] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingEmp ? 'Update Structure' : 'Save Worker Structure'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* MODAL 2: PROCESS SALARY / GIVE ADVANCE / BONUS */}
      <FormModal
        isOpen={payoutModalOpen}
        title={
          pEntryType === 'Advance'
            ? 'Give Worker Advance'
            : pEntryType === 'Bonus'
            ? 'Pay Bonus / Incentive'
            : 'Calculate & Pay Worker Salary'
        }
        onClose={() => {
          if (!saving) setPayoutModalOpen(false);
        }}
      >
        <form onSubmit={handlePayoutSubmit} className="space-y-4">
          {pError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {pError}
            </div>
          )}

          {/* Entry Type Switch */}
          <div className="grid grid-cols-3 gap-2">
            {(['Salary Payout', 'Advance', 'Bonus'] as SalaryEntryType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setPEntryType(t);
                  setPPaidTouched(false);
                  if (t === 'Salary Payout' && selectedPayoutEmp) {
                    setPOtherDeduction(String(selectedPayoutEmp.pfEsiDeduction));
                  }
                }}
                className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                  pEntryType === t
                    ? t === 'Advance'
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : t === 'Bonus'
                      ? 'bg-indigo-700 border-indigo-700 text-white'
                      : 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Employee / Worker *
              </label>
              <select
                value={pEmployeeId}
                onChange={(e) => handlePayoutEmployeeChange(e.target.value)}
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
              >
                <option value="">-- Choose Worker --</option>
                {employees.map((e) => (
                  <option key={e.employeeId} value={e.employeeId}>
                    {e.name} ({e.role} · {e.payType})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Salary Month
              </label>
              <input
                type="month"
                value={pMonth}
                onChange={(e) => setPMonth(e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {selectedPayoutEmp && (
            <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/80 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-indigo-950 font-semibold">
                {selectedPayoutEmp.payType}: {estimateMonthlyStructure(selectedPayoutEmp).baseLabel}{' '}
                · Allowances: {formatINR(selectedPayoutEmp.hraAllowance + selectedPayoutEmp.foodTravelAllowance)}{' '}
                · OT: {formatINR(selectedPayoutEmp.overtimeRatePerHr)}/hr
              </span>
              <span className="font-mono-num font-bold text-amber-800">
                Advance Khata: {formatINR(selectedPayoutEmp.advanceBalance)}
              </span>
            </div>
          )}

          {pEntryType === 'Salary Payout' ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {selectedPayoutEmp?.payType === 'Per-Kg Piece Rate'
                      ? 'Kg Processed *'
                      : 'Present Days *'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={pUnitsWorked}
                    onChange={(e) => {
                      setPUnitsWorked(e.target.value);
                      setPPaidTouched(false);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm font-bold text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                {selectedPayoutEmp?.payType !== 'Per-Kg Piece Rate' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Working Days
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={pWorkingDays}
                      onChange={(e) => {
                        setPWorkingDays(e.target.value);
                        setPPaidTouched(false);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      Overtime (hrs)
                    </span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={pOtHours}
                    onChange={(e) => {
                      setPOtHours(e.target.value);
                      setPPaidTouched(false);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bonus / Incentive (+)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={pBonus}
                    onChange={(e) => {
                      setPBonus(e.target.value);
                      setPPaidTouched(false);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-emerald-800 focus:bg-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Deduct Advance (−)
                    </label>
                    {selectedPayoutEmp && selectedPayoutEmp.advanceBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPAdvanceDeducted(String(selectedPayoutEmp.advanceBalance));
                          setPPaidTouched(false);
                        }}
                        className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
                      >
                        Full ({formatINR(selectedPayoutEmp.advanceBalance)})
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={pAdvanceDeducted}
                    onChange={(e) => {
                      setPAdvanceDeducted(e.target.value);
                      setPPaidTouched(false);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-amber-800 focus:bg-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    PF / ESI / Other (−)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={pOtherDeduction}
                    onChange={(e) => {
                      setPOtherDeduction(e.target.value);
                      setPPaidTouched(false);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-rose-700 focus:bg-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Live Formula Breakdown Box */}
              <div className="p-3.5 rounded-2xl bg-slate-900 text-white space-y-2">
                <div className="grid grid-cols-3 gap-2 text-xs text-slate-300">
                  <div>
                    <p className="text-[11px] text-slate-400">Base Earned</p>
                    <p className="font-mono-num font-bold text-white">
                      {formatINR(payoutCalc.basePay)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Allow. + OT</p>
                    <p className="font-mono-num font-bold text-sky-300">
                      +{formatINR(payoutCalc.allowances + payoutCalc.otPay)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-slate-400">Total Ded.</p>
                    <p className="font-mono-num font-bold text-rose-300">
                      −{formatINR(payoutCalc.advanceDeducted + payoutCalc.otherDeduction)}
                    </p>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-700 flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-200">
                    Net Payable Salary
                  </span>
                  <span className="text-xl font-extrabold font-mono-num text-emerald-300">
                    {formatINR(payoutCalc.netPayable)}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {pEntryType === 'Advance' ? 'Advance Amount (₹) *' : 'Bonus / Incentive Amount (₹) *'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={pDirectAmount}
                onChange={(e) => {
                  setPDirectAmount(e.target.value);
                  setPPaidTouched(false);
                }}
                placeholder="e.g. 2000"
                required
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-base font-bold text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
          )}

          {/* Payout Date + Paid Now */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payout Date</label>
              <input
                type="date"
                value={pDate}
                onChange={(e) => setPDate(e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 font-mono-num text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount Paid Now (₹)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={pPaidTouched ? pPaidAmount : String(payoutCalc.netPayable)}
                onChange={(e) => {
                  setPPaidTouched(true);
                  setPPaidAmount(e.target.value);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-emerald-400 bg-emerald-50/40 font-mono-num text-sm font-extrabold text-emerald-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Payment Proof Capture (Cash Signature / UPI Screenshot / Bank UTR) */}
          {effectivePaidAmount > 0 && (
            <PaymentProofInput
              amount={effectivePaidAmount}
              date={pDate}
              partyName={selectedPayoutEmp?.name || 'Worker'}
              directionLabel={`${pEntryType} Paid to Staff`}
              value={proofDraft}
              onChange={setProofDraft}
              requireVisualProof
            />
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={pNotes}
              onChange={(e) => setPNotes(e.target.value)}
              placeholder="Optional attendance remarks or bonus reason..."
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={pRecordInExpenses}
              onChange={(e) => setPRecordInExpenses(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
            />
            <span className="text-xs text-slate-700">
              <strong>Auto-sync to Expenses ("Staff Salary")</strong> so Cash Position &amp; Net Profit on your Dashboard stay up to date.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setPayoutModalOpen(false)}
              disabled={saving}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#047857] to-[#0D9488] hover:from-[#065F46] hover:to-[#0F766E] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : `Save ${pEntryType}`}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Delete Employee Confirmation */}
      <ConfirmDeleteModal
        isOpen={Boolean(deleteEmpTarget)}
        title="Remove Employee / Worker?"
        description={
          deleteEmpTarget
            ? `Remove ${deleteEmpTarget.name} (${deleteEmpTarget.employeeId} · ${deleteEmpTarget.role}) from the Employees salary structure?`
            : ''
        }
        deleting={saving}
        onCancel={() => setDeleteEmpTarget(null)}
        onConfirm={() => {
          if (!deleteEmpTarget) return;
          void onDeleteEmployee(deleteEmpTarget.rowNumber).then((ok) => {
            if (ok) setDeleteEmpTarget(null);
          });
        }}
      />

      {/* Delete Salary Record Confirmation */}
      <ConfirmDeleteModal
        isOpen={Boolean(deleteSalaryTarget)}
        title="Delete Salary Ledger Entry?"
        description={
          deleteSalaryTarget
            ? `Delete ${deleteSalaryTarget.employeeName} · ${deleteSalaryTarget.entryType} (${formatINR(
                deleteSalaryTarget.paidAmount
              )}) from Salary Ledger?`
            : ''
        }
        deleting={saving}
        onCancel={() => setDeleteSalaryTarget(null)}
        onConfirm={() => {
          if (!deleteSalaryTarget) return;
          void onDeleteSalaryRecord(deleteSalaryTarget.rowNumber).then((ok) => {
            if (ok) setDeleteSalaryTarget(null);
          });
        }}
      />

      {/* Payment Proof Viewer Modal */}
      <PaymentProofModal
        proof={viewingProof?.proof || null}
        directionLabel={viewingProof?.label}
        partyPhone={viewingProof?.phone}
        settings={settings}
        onClose={() => setViewingProof(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
