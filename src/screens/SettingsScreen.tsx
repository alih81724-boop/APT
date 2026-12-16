import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  RefreshCw,
  Lock,
  LogOut,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  BookOpen,
  Download,
  FileSpreadsheet,
  ExternalLink,
  Database,
  Link2,
  Unlink,
  Settings,
  ShieldCheck,
  Building2,
  Globe,
  Trash2,
} from 'lucide-react';
import { APPS_SCRIPT_TEMPLATE, isConfiguredUrl } from '../config';
import { buildSpreadsheetUrl } from '../services/googleSheetsDirect';
import { AppSettings, SheetConfig } from '../types';
import { downloadFreeHostingGuidePdf } from '../utils/freeHostingPdf';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface SettingsScreenProps {
  settings: AppSettings;
  sheetConfig: SheetConfig;
  googleEmail: string | null;
  googleConnected: boolean;
  firebaseConnected?: boolean;
  googleAuthLoading: boolean;
  saving: boolean;
  loading: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onCreateGoogleSheet: () => void;
  onConnectExistingGoogleSheet: (sheetUrlOrId: string) => Promise<void>;
  onDisconnectGoogleSheet: () => void;
  onDownloadSheetsReport?: () => void;
  onClearAllData: () => void;
  onSaveSettings: (next: AppSettings) => Promise<boolean>;
  onUpdateSheetConfig: (next: SheetConfig) => Promise<void>;
  onOpenUserGuide?: () => void;
  onDownloadUserGuide: () => void;
  onLockApp: () => void;
  onResetSession: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  sheetConfig,
  googleEmail,
  googleConnected,
  firebaseConnected = false,
  googleAuthLoading,
  saving,
  loading,
  onGoogleSignIn,
  onGoogleSignOut,
  onCreateGoogleSheet,
  onConnectExistingGoogleSheet,
  onDisconnectGoogleSheet,
  onDownloadSheetsReport,
  onClearAllData,
  onSaveSettings,
  onUpdateSheetConfig,
  onOpenUserGuide,
  onDownloadUserGuide,
  onLockApp,
  onResetSession,
}) => {
  const [firmName, setFirmName] = useState(settings.firmName);
  const [owner, setOwner] = useState(settings.owner);
  const [mobile, setMobile] = useState(settings.mobile);
  const [email, setEmail] = useState(settings.email);
  const [targetRecovery, setTargetRecovery] = useState(String(settings.targetRecoveryPercent));
  const [overdueDays, setOverdueDays] = useState(String(settings.overdueDays));

  const [sheetUrlInput, setSheetUrlInput] = useState(sheetConfig.spreadsheetId || '');
  const [webAppUrl, setWebAppUrl] = useState(sheetConfig.webAppUrl);
  const [token, setToken] = useState(sheetConfig.token);
  const [showToken, setShowToken] = useState(false);
  const [showAppsScriptSection, setShowAppsScriptSection] = useState(false);
  const [showScriptCode, setShowScriptCode] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setFirmName(settings.firmName);
    setOwner(settings.owner);
    setMobile(settings.mobile);
    setEmail(settings.email);
    setTargetRecovery(String(settings.targetRecoveryPercent));
    setOverdueDays(String(settings.overdueDays));
  }, [settings]);

  useEffect(() => {
    setWebAppUrl(sheetConfig.webAppUrl);
    setToken(sheetConfig.token);
    if (sheetConfig.spreadsheetId) {
      setSheetUrlInput(sheetConfig.spreadsheetId);
    }
  }, [sheetConfig]);

  const hasLinkedSpreadsheet = Boolean(sheetConfig.spreadsheetId?.trim());
  const isDirectLive = googleConnected && hasLinkedSpreadsheet;
  const isAppsScriptLive = isConfiguredUrl(sheetConfig.webAppUrl) && sheetConfig.token.trim().length > 0;

  const handleSaveBusinessSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      firmName: firmName.trim() || 'Arsh Prime Trading',
      owner: owner.trim() || 'Haider Ali',
      mobile: mobile.trim() || '8279910172',
      email: email.trim() || 'alih81724@gmail.com',
      targetRecoveryPercent: Math.max(1, Math.min(100, Number(targetRecovery) || 50)),
      overdueDays: Math.max(1, Math.round(Number(overdueDays) || 30)),
    });
  };

  const handleConnectExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetUrlInput.trim()) return;
    await onConnectExistingGoogleSheet(sheetUrlInput.trim());
  };

  const handleConnectAppsScript = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSheetConfig({
      ...sheetConfig,
      webAppUrl: webAppUrl.trim(),
      token: token.trim(),
    });
  };

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      {/* Slate-Sapphire-Teal Module Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#1E3A8A] to-[#0F766E] text-white p-5 sm:p-6 shadow-md shadow-slate-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 90% 18%, rgba(45, 212, 191, 0.5), transparent 44%), radial-gradient(circle at 12% 92%, rgba(59, 130, 246, 0.5), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Settings className="w-6 h-6 text-sky-100" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Settings &amp; Sync
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/90 mt-0.5">
              Connect Google Sheets, configure Arsh Prime Trading profile, manage ledger data, and download the User Guide
            </p>
          </div>
        </div>
      </div>

      {/* 1. Primary Google Sheets Direct Sync */}
      <section className="bg-white/95 border border-emerald-200/90 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#059669] to-[#0D9488] text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Firebase Cloud Backend &amp; Google Sheets Reports
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {isDirectLive
                  ? `Firebase Cloud + Google Sheet synced ("${sheetConfig.spreadsheetTitle || 'APT Ledger'}")`
                  : firebaseConnected
                  ? `Firebase Firestore Cloud active for ${googleEmail || 'your account'} · Export full Google Sheets (.xlsx) reports anytime`
                  : googleConnected
                  ? 'Google account connected · Create a new APT Sheet or link an existing Sheet URL'
                  : 'Sign in with Google to save all entries in Firebase Firestore Cloud and export Google Sheets (.xlsx) reports'}
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-bold ${
              isDirectLive || firebaseConnected
                ? 'text-emerald-700'
                : googleConnected
                ? 'text-amber-700'
                : 'text-slate-500'
            }`}
          >
            {isDirectLive
              ? 'Firebase + Sheet Live'
              : firebaseConnected
              ? 'Firebase Cloud Live'
              : googleConnected
              ? 'Select Sheet'
              : 'Local Mode'}
          </span>
        </div>

        {/* Step A: Google Sign-In Status */}
        {!googleConnected ? (
          <div className="p-4 sm:p-5 rounded-xl bg-gradient-to-r from-emerald-50/70 via-slate-50/70 to-sky-50/70 border border-emerald-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-slate-900">
                {hasLinkedSpreadsheet
                  ? 'Sign in with Google to resume syncing your linked spreadsheet'
                  : 'Step 1: Sign in with your Google account'}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                APT reads and updates your 9 ledger tabs (including Available_Stock and Gate_Log) directly in Google Sheets with your permission.
              </p>
            </div>
            <GoogleSignInButton
              onClick={onGoogleSignIn}
              loading={googleAuthLoading}
              label="Sign in with Google"
            />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Signed-in account bar */}
            <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-700">Signed in to Google Sheets</p>
                <p className="text-sm font-bold text-slate-900 truncate">
                  {googleEmail || 'Google Account Connected'}
                </p>
              </div>
              <button
                type="button"
                onClick={onGoogleSignOut}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Disconnect Google
              </button>
            </div>

            {/* Linked Spreadsheet Card */}
            {hasLinkedSpreadsheet && (
              <div className="p-4 rounded-xl bg-sky-50/60 border border-sky-200/80 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-sky-700">Connected Spreadsheet</p>
                    <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                      {sheetConfig.spreadsheetTitle || 'APT - Arsh Prime Trading Ledger'}
                    </p>
                    <p className="text-xs font-mono-num text-slate-500 truncate mt-0.5">
                      ID: {sheetConfig.spreadsheetId}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={buildSpreadsheetUrl(sheetConfig.spreadsheetId!)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#059669] to-[#0D9488] hover:from-[#047857] hover:to-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs"
                    >
                      <span>Open Google Sheet</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={onDisconnectGoogleSheet}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Unlink</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Actions: Download Google Sheets (.xlsx) Report + Create Blank Sheet */}
            <div className="flex flex-wrap items-center gap-3">
              {onDownloadSheetsReport && (
                <button
                  type="button"
                  onClick={onDownloadSheetsReport}
                  className="w-full sm:w-auto min-h-[52px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] hover:from-[#1E40AF] hover:to-[#0369A1] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Download Google Sheets Report (.xlsx)</span>
                </button>
              )}
              <button
                type="button"
                disabled={saving || loading}
                onClick={() => onCreateGoogleSheet()}
                className="w-full sm:w-auto min-h-[52px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#059669] to-[#0D9488] hover:from-[#047857] hover:to-[#0F766E] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-all shadow-xs"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>Create New Blank APT Google Sheet</span>
              </button>
            </div>

            {/* Link an Existing Google Sheet URL or ID */}
            <form onSubmit={handleConnectExisting} className="pt-3 border-t border-slate-100 space-y-2.5">
              <label className="block text-xs font-semibold text-slate-700">
                Or link an existing Google Sheet (paste full URL or Spreadsheet ID)
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={sheetUrlInput}
                  onChange={(e) => setSheetUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 min-h-[46px] px-3.5 py-2.5 text-sm font-mono-num bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                />
                <button
                  type="submit"
                  disabled={loading || saving || !sheetUrlInput.trim()}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] hover:from-[#1E40AF] hover:to-[#0369A1] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0 shadow-xs"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Link Sheet</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Clear All Ledger Data Action Bar */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-rose-600" />
              <span>Clean Ledger Data Reset</span>
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {firebaseConnected || isDirectLive
                ? 'Remove all operational rows across all 10 tabs in Firebase Cloud (and linked Google Sheet) while keeping Business Settings intact.'
                : 'Clear all locally stored ledger rows across Purchases, Sales, Stock, Gate Log, Recovery, Parties, Payroll, and Expenses.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onDownloadSheetsReport && !googleConnected && (
              <button
                type="button"
                onClick={onDownloadSheetsReport}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download Sheets (.xlsx)</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving || loading}
              onClick={onClearAllData}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>{firebaseConnected || isDirectLive ? 'Clear Cloud Data' : 'Clear Local Data'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Complete User Guide PDF Card */}
      <section className="relative overflow-hidden bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#7C2D12] text-white border border-slate-700/80 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md shadow-slate-900/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 88% 20%, rgba(251, 191, 36, 0.5), transparent 45%)',
          }}
        />
        <div className="relative z-10 flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-400/20 border border-amber-300/35 text-amber-300 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">APT User Guide &amp; Process Flow Chart</h2>
            <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-relaxed">
              Inspect the interactive 11-step copper trading Process Flow Chart or download the complete multi-page operations manual PDF with vector flowchart diagram.
            </p>
          </div>
        </div>
        <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0">
          {onOpenUserGuide && (
            <button
              type="button"
              onClick={onOpenUserGuide}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 border border-slate-500/70 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>Open Flow Chart</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDownloadUserGuide}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#F59E0B] hover:from-[#C2410C] hover:to-[#D97706] text-white font-bold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-all shadow-sm"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download PDF</span>
          </button>
        </div>
      </section>

      {/* 2B. Free Forever Hosting (No Credit Card) & Mobile App Install */}
      <section className="bg-white/95 border border-indigo-200/90 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#0284C7] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Netlify Deployment, Firebase Hosting &amp; Mobile App Install
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
              APT is pre-configured for one-click deployment on <strong>Netlify</strong> (via{' '}
              <span className="font-mono-num">netlify.toml</span> with popup-auth headers &amp; SPA routing) under{' '}
              <span className="font-mono-num font-semibold text-slate-800">{settings.email}</span>, backed by{' '}
              <strong>Firebase Firestore</strong>.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <p className="font-bold text-slate-900">1. Deploy on Netlify (Free)</p>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Connect GitHub on <strong>app.netlify.com</strong> (build: <span className="font-mono-num">npm run build</span>, publish: <span className="font-mono-num">dist</span>) or drag &amp; drop <span className="font-mono-num">dist/</span> into Netlify Drop.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <p className="font-bold text-slate-900">2. Allow Netlify Domain in Firebase</p>
            <p className="text-slate-600 mt-1 leading-relaxed">
              In Firebase Console -&gt; Authentication -&gt; Settings -&gt; Authorized domains, add your <span className="font-mono-num">your-site.netlify.app</span> URL so Google Login works live.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <p className="font-bold text-slate-900">3. Phone Home Screen App</p>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Full PWA manifest &amp; offline shell included so APT launches full-screen on Android and iPhone.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => downloadFreeHostingGuidePdf(settings)}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#0284C7] hover:from-[#4338CA] hover:to-[#0369A1] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-all"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download Free Hosting Guide (PDF)</span>
          </button>
          <PWAInstallButton variant="card" />
        </div>
      </section>

      {/* 3. Firm & Target Settings (Synced to Settings Sheet) */}
      <section className="bg-white/95 border border-blue-200/80 rounded-2xl p-5 sm:p-6 shadow-xs">
        <div className="flex items-start gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Business &amp; Alert Settings</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Saved directly to the Settings tab in your Google Sheet
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveBusinessSettings} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Firm Name</label>
              <input
                type="text"
                required
                value={firmName}
                onChange={(e) => setFirmName(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Owner / Admin
              </label>
              <input
                type="text"
                required
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Mobile</label>
              <input
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Target Recovery (%)
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="1"
                max="100"
                step="0.5"
                required
                value={targetRecovery}
                onChange={(e) => setTargetRecovery(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Overdue Threshold (Days)
              </label>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="365"
                required
                value={overdueDays}
                onChange={(e) => setOverdueDays(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] hover:from-[#1E40AF] hover:to-[#0369A1] text-white font-semibold text-sm disabled:opacity-60 cursor-pointer transition-all shadow-xs"
          >
            {saving ? 'Saving...' : 'Save Business Settings'}
          </button>
        </form>
      </section>

      {/* 4. Advanced: Optional Google Apps Script Web App Fallback */}
      <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6">
        <button
          type="button"
          onClick={() => setShowAppsScriptSection((prev) => !prev)}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div>
            <h2 className="text-base font-bold text-stone-900">
              Advanced: Apps Script Web App Connection
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {isAppsScriptLive
                ? 'Configured · Active when Google Sheets Direct Sync is not linked'
                : 'Optional alternative if you prefer syncing via a custom Apps Script URL & Token'}
            </p>
          </div>
          {showAppsScriptSection ? (
            <ChevronUp className="w-4 h-4 text-stone-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
          )}
        </button>

        {showAppsScriptSection && (
          <div className="mt-5 pt-4 border-t border-stone-100 space-y-4">
            <form onSubmit={handleConnectAppsScript} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-stone-800 mb-1.5">
                  Apps Script Web App URL
                </label>
                <input
                  type="url"
                  value={webAppUrl}
                  onChange={(e) => setWebAppUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full min-h-[48px] px-3.5 py-2.5 text-sm font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-800 mb-1.5">
                  Secret Token (stored in session only)
                </label>
                <div className="relative">
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Enter your secret Apps Script token"
                    className="w-full min-h-[48px] pl-3.5 pr-12 py-2.5 text-sm font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-stone-500 hover:text-stone-900 cursor-pointer"
                  >
                    {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'Connecting & Loading...' : 'Save Apps Script & Sync'}</span>
              </button>
            </form>

            <div className="pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setShowScriptCode((prev) => !prev)}
                className="min-h-[44px] w-full flex items-center justify-between text-left text-xs sm:text-sm font-semibold text-stone-700 hover:text-stone-900 cursor-pointer"
              >
                <span>View matching Google Apps Script code (Code.gs)</span>
                {showScriptCode ? (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                )}
              </button>

              {showScriptCode && (
                <div className="mt-3 space-y-2.5">
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Ensure your Google Sheet has 9 tabs named exactly: <strong>Purchases</strong>,{' '}
                    <strong>Sales</strong>, <strong>Recovery</strong>, <strong>Parties</strong>,{' '}
                    <strong>Expenses</strong>, <strong>Payments</strong>, <strong>Available_Stock</strong>,{' '}
                    <strong>Gate_Log</strong>, and <strong>Settings</strong> with the header row in Row 1.
                  </p>
                  <pre className="p-3.5 rounded-xl bg-stone-900 text-stone-100 text-xs font-mono-num overflow-x-auto max-h-64">
                    {APPS_SCRIPT_TEMPLATE}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyTemplate}
                    className="mt-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? 'Copied Code.gs' : 'Copy Apps Script Code'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 5. Admin Session Security */}
      <section className="bg-white/95 border border-rose-200/80 rounded-2xl p-5 sm:p-6 shadow-xs">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Session Security</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Your PIN and Google Sheets access token are never saved permanently in browser storage. Closing the tab clears active access automatically.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onLockApp}
            className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Lock className="w-4 h-4 text-slate-700" />
            <span>Lock Screen</span>
          </button>
          <button
            type="button"
            onClick={onResetSession}
            className="min-h-[48px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:from-[#9F1239] hover:to-[#BE123C] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out &amp; Clear Session</span>
          </button>
        </div>
      </section>
    </div>
  );
};
