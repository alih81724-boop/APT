import { jsPDF } from 'jspdf';
import { AppSettings } from '../types';
import { formatDisplayDate, getTodayISO } from './formatters';

interface GuideSection {
  chapter: string;
  title: string;
  intro: string;
  bullets: Array<{ heading: string; body: string }>;
  callout?: { label: string; text: string };
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    chapter: 'CHAPTER 01',
    title: 'Getting Started & Admin Security',
    intro:
      'APT (Arsh Prime Trading) is a single-admin mobile and desktop ledger built specifically for copper scrap trading, furnace recovery tracking, and financial valuation.',
    bullets: [
      {
        heading: 'Authorized Admin Account',
        body: 'Access is locked exclusively to the registered administrator email (alih81724@gmail.com by default, editable inside Settings).',
      },
      {
        heading: 'First-Time Session PIN Setup',
        body: 'When opening APT for the first time in a browser session, enter your admin email and choose a 4 to 6 digit numeric PIN. Your PIN is cryptographically hashed using SHA-256 and kept strictly in sessionStorage.',
      },
      {
        heading: 'Zero Persistent Sensitive Storage',
        body: 'Neither your PIN nor your Google Apps Script Secret Token is written to permanent browser storage. Closing the tab clears session credentials automatically.',
      },
      {
        heading: 'Instant Screen Lock',
        body: 'Tap the Lock icon in the top bar or Lock Screen in Settings whenever stepping away from your phone or desk to require your PIN before resuming.',
      },
    ],
    callout: {
      label: 'SECURITY BEST PRACTICE',
      text: 'Use a private 4–6 digit PIN that you do not share. If you forget your active session PIN, tap "Reset Session PIN" on the login screen to establish a new one.',
    },
  },
  {
    chapter: 'CHAPTER 02',
    title: 'Connecting Your Google Sheet (Live Sync)',
    intro:
      'All business records are stored directly inside your own Google Spreadsheet via a lightweight Google Apps Script Web App—giving you complete ownership and instant spreadsheet backup.',
    bullets: [
      {
        heading: 'Step 1 — Prepare the 6 Sheet Tabs',
        body: 'Create a Google Sheet with six tabs named exactly: Purchases, Sales, Recovery, Parties, Expenses, and Settings. Add the exact column headers in Row 1 of each tab as listed in Chapter 07.',
      },
      {
        heading: 'Step 2 — Deploy the Apps Script Web App',
        body: 'In Google Sheets, open Extensions > Apps Script. Copy the ready-made Code.gs script from APT Settings > Google Sheet Connection, set your custom SECRET_TOKEN, and click Deploy > New Deployment > Web App.',
      },
      {
        heading: 'Step 3 — Deployment Permissions',
        body: 'Set "Execute as" to Me and "Who has access" to Anyone. Authorize the script and copy the generated https://script.google.com/macros/s/.../exec URL.',
      },
      {
        heading: 'Step 4 — Connect Inside APT',
        body: 'Open Settings > Google Sheet Connection, paste your Web App URL and Secret Token, and click "Save Connection & Sync". APT automatically loads all 6 tabs on open and refreshes after every save, edit, or delete.',
      },
    ],
    callout: {
      label: 'TEMPORARY SESSION MODE',
      text: 'Before connecting your live sheet URL, APT operates cleanly in temporary session mode so you can test entries, charts, and PDF invoices without risking live data.',
    },
  },
  {
    chapter: 'CHAPTER 03',
    title: 'Executive Dashboard & Business Health',
    intro:
      'The Dashboard gives Haider Ali an instant, live view of copper inventory, cash position, profitability, recovery efficiency, and plain-English operational alerts.',
    bullets: [
      {
        heading: 'Copper Stock & Valuation Hero',
        body: 'Displays your live Copper stock in kilograms alongside its total monetary value calculated at running average cost per kg, plus total inventory value across all scrap and refined grades.',
      },
      {
        heading: 'Receivable, Payable & Cash Position',
        body: 'Tracks total pending collections from buyers, unpaid supplier balances, and live Cash Position (Total Received - Total Paid - Total Expenses).',
      },
      {
        heading: 'Estimated Profit & Margin',
        body: 'Automatically deducts Cost of Goods Sold (COGS), Recovery processing costs, and Operating Expenses from Total Sales to display real-time profit and net margin percentage.',
      },
      {
        heading: 'Average Recovery Yield vs Target',
        body: 'Compares cumulative copper recovery percentage against your target threshold (default 50%). Turns emerald green with an "Above Target" indicator when meeting target, or crimson red when below target.',
      },
      {
        heading: 'Business Health Advisory',
        body: 'Continuously scans your live sheet data to flag overdue buyer collections, overdue supplier bills, credit limit breaches, negative cash outflow, and stock weight mismatches.',
      },
    ],
  },
  {
    chapter: 'CHAPTER 04',
    title: 'Purchases, Sales & PDF Invoice Sharing',
    intro:
      'Record every inbound scrap purchase and outbound copper dispatch with zero manual arithmetic. Generate professional PDF receipts and share them via WhatsApp in one tap.',
    bullets: [
      {
        heading: 'Recording Purchases',
        body: 'Enter Date, Supplier, Material, Weight (kg), Rate per kg, and Paid amount. APT computes Total (Weight x Rate) and Balance (Total - Paid) automatically. Use "Mark Full Paid" for cash purchases.',
      },
      {
        heading: 'Recording Sales with Live Stock Check',
        body: 'When selecting a material in Add Sale, APT displays your current available stock in kg so you avoid accidental overselling. Total and Receivable Balance calculate automatically.',
      },
      {
        heading: 'Share Invoice (PDF & WhatsApp)',
        body: 'Tap "Share Invoice" on any Purchase or Sale card to preview a formatted Arsh Prime Trading voucher showing firm details, party address/phone, material weight, rate, total, paid/received, and balance due.',
      },
      {
        heading: 'Download or Send Directly',
        body: 'Choose "Download PDF Invoice" for an A4 print-ready PDF, "Share PDF via WhatsApp" on mobile phones supporting file sharing, or "WhatsApp Receipt" to open a pre-addressed WhatsApp message for that party.',
      },
      {
        heading: 'Protected Deletions',
        body: 'Every delete action opens an explicit confirmation dialog showing the supplier/buyer, material, weight, and amount before permanently removing the row from Google Sheets.',
      },
    ],
  },
  {
    chapter: 'CHAPTER 05',
    title: 'Copper Recovery Batch Tracking',
    intro:
      'Monitor scrap-to-copper smelting and stripping efficiency batch by batch while automatically synchronizing both raw scrap inventory and refined copper stock.',
    bullets: [
      {
        heading: 'Logging a Recovery Batch',
        body: 'Select Date, Input Scrap Material (e.g., Copper Wire Scrap or Armature Scrap), Input Weight (kg), Pure Copper Output (kg), Recovery Cost (fuel/furnace/labour), and optional batch notes.',
      },
      {
        heading: 'Automatic 2-Decimal Yield',
        body: 'Recovery Percent is strictly auto-calculated as (Copper Output kg / Input kg) x 100 rounded to 2 decimals. Filter batches by "Above Target" or "Below Target" to spot low-yield suppliers.',
      },
      {
        heading: 'Automatic Stock Transformation',
        body: 'Each recovery entry subtracts Input Weight from the corresponding scrap material stock and adds Copper Output Weight directly to your primary Copper inventory.',
      },
    ],
  },
  {
    chapter: 'CHAPTER 06',
    title: 'Parties, Credit Limits, Expenses & Reports',
    intro:
      'Keep supplier and buyer accounts organized, monitor credit exposure, categorize daily overhead costs, and export formal daily cash ledgers.',
    bullets: [
      {
        heading: 'Party Accounts & Live Ledger',
        body: 'Classify contacts as Supplier, Buyer, or Both. APT calculates live Payable and Receivable balances automatically from matching transactions. Tap any party phone number to dial immediately, or open "Ledger" to view full history.',
      },
      {
        heading: 'Credit Limit & Overdue Monitoring',
        body: 'Set a Credit Limit for buyers. If unreceived sales exceed the credit limit, APT flags the party card and adds an alert on the Dashboard Business Health panel.',
      },
      {
        heading: 'Categorized Expenses',
        body: 'Log Transport, Labour, Electricity, Furnace/Fuel, Rent, Packaging, Maintenance, and Office expenses. Every expense immediately updates Cash Position and Estimated Profit.',
      },
      {
        heading: 'Reports & Printable Daily Ledger',
        body: 'Open Reports from the Dashboard, Expenses, or main navigation. Filter by Today, 7 Days, This Month, 30 Days, All Time, or custom From/To dates to inspect the visual Expense Category chart and export your Daily Ledger as PDF, CSV, or Print.',
      },
    ],
  },
];

export function downloadUserGuidePdf(settings: AppSettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  const copper = { r: 154, g: 52, b: 18 };
  const dark = { r: 28, g: 25, b: 23 };
  const muted = { r: 87, g: 83, b: 78 };

  let currentPage = 1;

  const drawPageChrome = (pageNum: number) => {
    doc.setFillColor(copper.r, copper.g, copper.b);
    doc.rect(0, 0, pageWidth, 4.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(copper.r, copper.g, copper.b);
    doc.text('APT  |  ARSH PRIME TRADING USER GUIDE', margin, 12);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 113, 108);
    doc.text(`Page ${pageNum}`, pageWidth - margin, 12, { align: 'right' });

    doc.setDrawColor(231, 229, 228);
    doc.setLineWidth(0.3);
    doc.line(margin, 14.5, pageWidth - margin, 14.5);

    // Footer
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    doc.setFontSize(8);
    doc.setTextColor(140, 134, 128);
    doc.text(
      `${settings.firmName}  |  Admin: ${settings.owner} (${settings.mobile})  |  ${settings.email}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' }
    );
  };

  // ==================== COVER PAGE ====================
  // Deep charcoal industrial cover banner
  doc.setFillColor(20, 18, 16);
  doc.rect(0, 0, pageWidth, 118, 'F');
  doc.setFillColor(copper.r, copper.g, copper.b);
  doc.rect(0, 118, pageWidth, 4, 'F');

  // Vector APT Copper Emblem on cover
  const ex = margin;
  const ey = 26;
  doc.setFillColor(34, 30, 28);
  doc.setDrawColor(234, 88, 12);
  doc.setLineWidth(1.1);
  doc.roundedRect(ex, ey, 22, 22, 4.5, 4.5, 'FD');

  doc.setFillColor(234, 88, 12);
  doc.triangle(ex + 11, ey + 4.5, ex + 17.5, ey + 17.5, ex + 4.5, ey + 17.5, 'F');
  doc.setFillColor(20, 18, 16);
  doc.triangle(ex + 11, ey + 9.2, ex + 14.3, ey + 17.5, ex + 7.7, ey + 17.5, 'F');
  doc.setFillColor(253, 230, 138);
  doc.rect(ex + 7.5, ey + 14.2, 7, 1.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(251, 191, 36);
  doc.text('OFFICIAL OPERATIONS & LEDGER MANUAL', margin, 60);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(28);
  doc.setTextColor(255, 255, 255);
  doc.text('APT User Guide', margin, 74);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(214, 211, 209);
  doc.text(`${settings.firmName} — Copper Trading & Recovery System`, margin, 84);

  doc.setFontSize(9.5);
  doc.setTextColor(168, 162, 158);
  doc.text(
    `Prepared for ${settings.owner} (Administrator)  |  Generated ${formatDisplayDate(getTodayISO())}`,
    margin,
    102
  );

  // Executive Metadata Card on Cover
  let y = 136;
  doc.setFillColor(250, 250, 249);
  doc.setDrawColor(214, 211, 209);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, y, contentWidth, 38, 3, 3, 'FD');

  const metaCols = [
    { label: 'FIRM NAME', value: settings.firmName },
    { label: 'ADMINISTRATOR', value: settings.owner },
    { label: 'CONTACT MOBILE', value: settings.mobile },
    { label: 'ADMIN EMAIL', value: settings.email },
  ];
  metaCols.forEach((m, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const mx = margin + 6 + col * (contentWidth / 2);
    const my = y + 10 + row * 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 113, 108);
    doc.text(m.label, mx, my);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(dark.r, dark.g, dark.b);
    doc.text(m.value, mx, my + 5.5);
  });

  // Table of Contents on Cover
  y += 50;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(dark.r, dark.g, dark.b);
  doc.text('Contents Overview', margin, y);

  y += 7;
  const tocItems = [
    ['00a', 'End-to-End Business Process Flow Chart Diagram'],
    ['00b', 'Store Warehouse Racks & Boxes Floorplan Diagram'],
    ['01', 'Getting Started & Admin Security'],
    ['02', 'Connecting Your Google Sheet (11 Live Tabs)'],
    ['03', 'Executive Dashboard & Business Health'],
    ['04', 'Gate In/Out, Purchases, Stock Racks & Batch-Locked Sales'],
    ['05', 'Copper Recovery Batch Tracking'],
    ['06', 'Parties, Staff Salary Structure, Expenses & Reports'],
    ['07', '11-Tab Google Sheet Columns & Financial Formulas'],
    ['08', 'Daily Operations Checklist & Troubleshooting'],
  ];

  tocItems.forEach(([num, label]) => {
    doc.setDrawColor(231, 229, 228);
    doc.line(margin, y + 6.2, pageWidth - margin, y + 6.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(copper.r, copper.g, copper.b);
    doc.text(num, margin + 1, y + 4.3);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(dark.r, dark.g, dark.b);
    doc.text(label, margin + 12, y + 4.3);
    y += 8.2;
  });

  doc.setFontSize(8);
  doc.setTextColor(140, 134, 128);
  doc.text(
    `Target Recovery Benchmark: ${settings.targetRecoveryPercent}%   |   Overdue Alert Threshold: ${settings.overdueDays} Days`,
    pageWidth / 2,
    pageHeight - 10,
    { align: 'center' }
  );

  // ==================== CONTENT CHAPTERS ====================
  const startNewPage = () => {
    doc.addPage();
    currentPage += 1;
    drawPageChrome(currentPage);
    y = 24;
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 20) {
      startNewPage();
    }
  };

  // ==================== PAGE 2: PROCESS FLOW CHART DIAGRAM ====================
  startNewPage();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(copper.r, copper.g, copper.b);
  doc.text('OPERATIONAL BLUEPRINT', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(dark.r, dark.g, dark.b);
  doc.text('End-to-End Copper Trading Process Flow Chart', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(muted.r, muted.g, muted.b);
  doc.text(
    'Complete 11-stage workflow from Weighbridge Gate In to Daily Closing Reports. Each page includes an automatic Next-Page redirect after saving.',
    margin,
    y,
    { maxWidth: contentWidth }
  );
  y += 12;

  interface FlowNodePdf {
    num: string;
    title: string;
    sub: string;
    tab: string;
    rgb: [number, number, number];
  }

  const flowRows: FlowNodePdf[][] = [
    [
      {
        num: '01',
        title: 'Gate In / Scale',
        sub: 'Kanta photo & net kg',
        tab: 'Gate_Log',
        rgb: [3, 105, 161],
      },
      {
        num: '02',
        title: 'Scrap Purchase',
        sub: 'Bill + Auto Batch ID',
        tab: 'Purchases',
        rgb: [29, 78, 216],
      },
      {
        num: '03',
        title: 'Available Stock',
        sub: 'Rack & Box tracking',
        tab: 'Available_Stock',
        rgb: [180, 83, 9],
      },
      {
        num: '04',
        title: 'Copper Recovery',
        sub: 'Yield % + Vault Batch',
        tab: 'Recovery',
        rgb: [194, 65, 12],
      },
    ],
    [
      {
        num: '05',
        title: 'Batch Sales',
        sub: 'Anti-theft ID deduct',
        tab: 'Sales',
        rgb: [4, 120, 87],
      },
      {
        num: '06',
        title: 'Payments & Proofs',
        sub: 'Cash / UPI / UTR',
        tab: 'Payments',
        rgb: [15, 118, 110],
      },
      {
        num: '07',
        title: 'Parties Khata',
        sub: 'Credit & Overdues',
        tab: 'Parties',
        rgb: [67, 56, 202],
      },
      {
        num: '08',
        title: 'Staff & Salary',
        sub: 'Rates, OT & Payslip',
        tab: 'Employees + Salary',
        rgb: [49, 46, 129],
      },
    ],
    [
      {
        num: '09',
        title: 'Expenses',
        sub: 'Fuel, Rent & Salary',
        tab: 'Expenses',
        rgb: [190, 18, 60],
      },
      {
        num: '10',
        title: 'Reports & Ledger',
        sub: 'Daily PDF / CSV',
        tab: 'All Tabs Summary',
        rgb: [15, 118, 110],
      },
      {
        num: '11',
        title: 'Dashboard',
        sub: 'Stock, Cash & Profit',
        tab: 'Live KPIs',
        rgb: [234, 88, 12],
      },
    ],
  ];

  const boxW = 39;
  const boxH = 29;
  const gapX = 7.3;
  const gapY = 17;

  flowRows.forEach((row, rIdx) => {
    const rowY = y + rIdx * (boxH + gapY);

    row.forEach((node, cIdx) => {
      const boxX = margin + cIdx * (boxW + gapX);
      const [cr, cg, cb] = node.rgb;

      // Node outer box
      doc.setFillColor(250, 250, 252);
      doc.setDrawColor(cr, cg, cb);
      doc.setLineWidth(0.55);
      doc.roundedRect(boxX, rowY, boxW, boxH, 2.5, 2.5, 'FD');

      // Colored header strip
      doc.setFillColor(cr, cg, cb);
      doc.roundedRect(boxX, rowY, boxW, 7.2, 2.2, 2.2, 'F');
      doc.rect(boxX, rowY + 4.5, boxW, 2.7, 'F');

      // Step number & header label
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`STEP ${node.num}`, boxX + 2.5, rowY + 4.9);

      // Title
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(dark.r, dark.g, dark.b);
      doc.text(node.title, boxX + 2.5, rowY + 13.5);

      // Sub text
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(muted.r, muted.g, muted.b);
      doc.text(node.sub, boxX + 2.5, rowY + 18.8);

      // Sheet tab footer
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(boxX + 2, rowY + 22, boxX + boxW - 2, rowY + 22);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(cr, cg, cb);
      doc.text(node.tab, boxX + 2.5, rowY + 26.3);

      // Horizontal arrow to next node in row
      if (cIdx < row.length - 1) {
        const ax1 = boxX + boxW + 0.8;
        const ax2 = boxX + boxW + gapX - 1;
        const ay = rowY + boxH / 2;
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.6);
        doc.line(ax1, ay, ax2, ay);
        doc.setFillColor(100, 116, 139);
        doc.triangle(ax2, ay, ax2 - 2.3, ay - 1.5, ax2 - 2.3, ay + 1.5, 'F');
      }
    });

    // Row-to-row connector line from last box in row down to first box in next row
    if (rIdx < flowRows.length - 1) {
      const lastX = margin + (row.length - 1) * (boxW + gapX) + boxW / 2;
      const startY = rowY + boxH;
      const midY = rowY + boxH + gapY / 2;
      const nextFirstX = margin + boxW / 2;
      const endY = rowY + boxH + gapY - 0.8;

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.55);
      doc.line(lastX, startY, lastX, midY);
      doc.line(lastX, midY, nextFirstX, midY);
      doc.line(nextFirstX, midY, nextFirstX, endY);
      doc.setFillColor(71, 85, 105);
      doc.triangle(nextFirstX, endY, nextFirstX - 1.6, endY - 2.3, nextFirstX + 1.6, endY - 2.3, 'F');
    }
  });

  // Auto-sync summary box below the flowchart
  const syncBoxY = y + 3 * boxH + 2 * gapY + 12;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, syncBoxY, contentWidth, 56, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(copper.r, copper.g, copper.b);
  doc.text('AUTOMATIC BACKGROUND DATA FLOW & ANTI-THEFT RULES', margin + 5, syncBoxY + 8);

  const flowRules = [
    '1. Gate In / Purchase  -->  Auto-creates unique Batch ID & Rack/Box slot inside Available_Stock.',
    '2. Copper Recovery  -->  Deducts raw scrap kg and adds Pure Copper Output into Vault Rack 1.',
    '3. Batch-Locked Sale  -->  Requires selecting an active Batch ID and deducts sold weight automatically.',
    '4. Staff Salary Payout  -->  Auto-adjusts Worker Advance Khata and optionally records Staff Salary in Expenses.',
    '5. Next-Page Redirect  -->  Completing any entry prompts a one-tap redirect to the next stage in this diagram.',
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.7);
  doc.setTextColor(dark.r, dark.g, dark.b);
  flowRules.forEach((rule, idx) => {
    doc.text(rule, margin + 5, syncBoxY + 16.5 + idx * 7.6, { maxWidth: contentWidth - 10 });
  });

  // ==================== PAGE 3: STORE WAREHOUSE RACKS & BOXES DIAGRAM ====================
  startNewPage();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(copper.r, copper.g, copper.b);
  doc.text('PHYSICAL STORAGE BLUEPRINT', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(dark.r, dark.g, dark.b);
  doc.text('Store Warehouse Racks & Boxes Floorplan Diagram', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(muted.r, muted.g, muted.b);
  doc.text(
    'Every incoming scrap lot and recovered pure copper batch is tagged with a unique Batch ID and stored in a numbered Rack & Box slot to prevent weight leakage or pilferage.',
    margin,
    y,
    { maxWidth: contentWidth }
  );
  y += 12;

  // Top Material Flow Strip (Gate In -> Racks A/B -> Furnace -> Vault Rack 1 -> Gate Out)
  const bayW = 31.5;
  const bayGap = 5.1;
  const bayH = 19;
  const bays: Array<{ label: string; sub: string; rgb: [number, number, number] }> = [
    { label: '1. GATE IN', sub: 'Kanta Scale', rgb: [3, 105, 161] },
    { label: '2. RACK A & B', sub: 'Scrap Boxes', rgb: [180, 83, 9] },
    { label: '3. FURNACE', sub: 'Recovery Run', rgb: [194, 65, 12] },
    { label: '4. VAULT RACK 1', sub: 'Pure Copper', rgb: [4, 120, 87] },
    { label: '5. GATE OUT', sub: 'Sale Dispatch', rgb: [15, 23, 42] },
  ];

  bays.forEach((bay, idx) => {
    const bx = margin + idx * (bayW + bayGap);
    const [r, g, b] = bay.rgb;
    doc.setFillColor(r, g, b);
    doc.roundedRect(bx, y, bayW, bayH, 2.2, 2.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(255, 255, 255);
    doc.text(bay.label, bx + bayW / 2, y + 8, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(226, 232, 240);
    doc.text(bay.sub, bx + bayW / 2, y + 14, { align: 'center' });

    if (idx < bays.length - 1) {
      const ax1 = bx + bayW + 0.6;
      const ax2 = bx + bayW + bayGap - 0.8;
      const ay = y + bayH / 2;
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.55);
      doc.line(ax1, ay, ax2, ay);
      doc.setFillColor(100, 116, 139);
      doc.triangle(ax2, ay, ax2 - 2, ay - 1.3, ax2 - 2, ay + 1.3, 'F');
    }
  });

  y += bayH + 10;

  // 3 Side-by-Side Warehouse Rack Cabinets with Boxes 01 - 04
  const rackW = (contentWidth - 10) / 3;
  const rackH = 126;
  const rackDefsPdf: Array<{
    zone: string;
    title: string;
    sub: string;
    rgb: [number, number, number];
    boxes: Array<{ code: string; desc: string; tag: string }>;
  }> = [
    {
      zone: 'ZONE 01 · INBOUND SCRAP',
      title: 'RACK A',
      sub: 'Raw Incoming Scrap',
      rgb: [3, 105, 161],
      boxes: [
        { code: 'Rack A - Box 01', desc: 'Copper Wire Scrap', tag: 'Gate In / Purchase' },
        { code: 'Rack A - Box 02', desc: 'Armature & Motor Scrap', tag: 'Gate In / Purchase' },
        { code: 'Rack A - Box 03', desc: 'Burnt Copper / Cable', tag: 'Gate In / Purchase' },
        { code: 'Rack A - Box 04', desc: 'Mixed Incoming Lots', tag: 'Weighbridge Hold' },
      ],
    },
    {
      zone: 'ZONE 02 · PRE-FURNACE',
      title: 'RACK B',
      sub: 'Graded & Ready Scrap',
      rgb: [180, 83, 9],
      boxes: [
        { code: 'Rack B - Box 01', desc: 'High-Yield Wire Grade', tag: 'Ready for Furnace' },
        { code: 'Rack B - Box 02', desc: 'Stripped / Peeled Lots', tag: 'Ready for Furnace' },
        { code: 'Rack B - Box 03', desc: 'Brass / Heavy Metal', tag: 'Direct Sale / Sort' },
        { code: 'Rack B - Box 04', desc: 'Furnace Staging Bin', tag: 'Next Shift Input' },
      ],
    },
    {
      zone: 'ZONE 03 · SECURED VAULT',
      title: 'VAULT RACK 1',
      sub: 'Pure Refined Copper',
      rgb: [4, 120, 87],
      boxes: [
        { code: 'Vault Rack 1 - Box 01', desc: 'Recovered Pure Copper', tag: 'Auto from Recovery' },
        { code: 'Vault Rack 1 - Box 02', desc: 'Bright Bare Copper', tag: 'Batch-Locked Sale' },
        { code: 'Vault Rack 1 - Box 03', desc: 'Packed Dispatch Bundles', tag: 'Awaiting Gate Out' },
        { code: 'Vault Rack 1 - Box 04', desc: 'Sealed Reserve Stock', tag: 'High-Grade Vault' },
      ],
    },
  ];

  rackDefsPdf.forEach((rack, rIdx) => {
    const rx = margin + rIdx * (rackW + 5);
    const [r, g, b] = rack.rgb;

    // Outer cabinet frame
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(r, g, b);
    doc.setLineWidth(0.6);
    doc.roundedRect(rx, y, rackW, rackH, 3, 3, 'FD');

    // Rack Header Banner
    doc.setFillColor(r, g, b);
    doc.roundedRect(rx, y, rackW, 20, 2.6, 2.6, 'F');
    doc.rect(rx, y + 16, rackW, 4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(226, 232, 240);
    doc.text(rack.zone, rx + 3.5, y + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text(rack.title, rx + 3.5, y + 12.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(241, 245, 249);
    doc.text(rack.sub, rx + 3.5, y + 17.8);

    // 4 Stacked Box Slots inside the Rack Cabinet
    rack.boxes.forEach((box, bIdx) => {
      const boxY = y + 24 + bIdx * 24.5;
      const boxHSlot = 21.5;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(rx + 3.5, boxY, rackW - 7, boxHSlot, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(r, g, b);
      doc.text(box.code, rx + 6, boxY + 6.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(dark.r, dark.g, dark.b);
      doc.text(box.desc, rx + 6, boxY + 12.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(muted.r, muted.g, muted.b);
      doc.text(box.tag, rx + 6, boxY + 18.2);
    });
  });

  // Batch ID Prefix Coding & Reference Linking Box
  const legendY = y + rackH + 9;
  doc.setFillColor(250, 250, 249);
  doc.setDrawColor(214, 211, 209);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, legendY, contentWidth, 55, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(copper.r, copper.g, copper.b);
  doc.text('BATCH ID CODING & ERROR-FREE REFERENCE CHAIN', margin + 5, legendY + 8);

  const storageProtocol = [
    'G-XXXXXX  (Gate In Batch)  -->  Created at Gate In Kanta; linked inside Purchases so stock is never double-counted.',
    'B-XXXXXX  (Purchase Batch) -->  Auto-registered when logging a direct Purchase without a prior Gate In slip.',
    'R-XXXXXX  (Recovery Batch) -->  Pure Copper output stored in Vault Rack 1 while deducting linked input scrap kg.',
    'OP-XXXXX  (Opening Audit)  -->  Manual rack/box registration for initial warehouse opening stock.',
    'Anti-Theft Dispatch Rule   -->  Sales lock to a Batch ID and carry Expected Weight to Gate Out to detect scale variance.',
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(dark.r, dark.g, dark.b);
  storageProtocol.forEach((line, idx) => {
    doc.text(line, margin + 5, legendY + 16.5 + idx * 7.4, { maxWidth: contentWidth - 10 });
  });

  // ==================== CONTENT CHAPTERS ====================
  startNewPage();

  for (const section of GUIDE_SECTIONS) {
    ensureSpace(42);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(copper.r, copper.g, copper.b);
    doc.text(section.chapter, margin, y);
    y += 5.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(dark.r, dark.g, dark.b);
    doc.text(section.title, margin, y);
    y += 6.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.8);
    doc.setTextColor(muted.r, muted.g, muted.b);
    const introLines = doc.splitTextToSize(section.intro, contentWidth) as string[];
    doc.text(introLines, margin, y);
    y += introLines.length * 4.8 + 4;

    for (const item of section.bullets) {
      const bodyLines = doc.splitTextToSize(item.body, contentWidth - 7) as string[];
      const blockHeight = 5.5 + bodyLines.length * 4.5 + 3.5;
      ensureSpace(blockHeight);

      doc.setFillColor(copper.r, copper.g, copper.b);
      doc.circle(margin + 1.8, y - 1.2, 1.1, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(dark.r, dark.g, dark.b);
      doc.text(item.heading, margin + 6, y);
      y += 4.8;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.3);
      doc.setTextColor(muted.r, muted.g, muted.b);
      doc.text(bodyLines, margin + 6, y);
      y += bodyLines.length * 4.5 + 3.5;
    }

    if (section.callout) {
      const calloutLines = doc.splitTextToSize(section.callout.text, contentWidth - 10) as string[];
      const boxH = 10 + calloutLines.length * 4.5;
      ensureSpace(boxH + 4);

      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(245, 158, 11);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, y, contentWidth, boxH, 2.5, 2.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(copper.r, copper.g, copper.b);
      doc.text(section.callout.label, margin + 5, y + 5.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(dark.r, dark.g, dark.b);
      doc.text(calloutLines, margin + 5, y + 10.5);
      y += boxH + 6;
    } else {
      y += 4;
    }
  }

  // ==================== CHAPTER 07: SHEETS & FORMULAS ====================
  ensureSpace(75);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(copper.r, copper.g, copper.b);
  doc.text('CHAPTER 07', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(dark.r, dark.g, dark.b);
  doc.text('Google Sheet Columns & Financial Formula Reference', margin, y);
  y += 8;

  // Sheet Structure Table
  doc.setFillColor(28, 25, 23);
  doc.rect(margin, y, contentWidth, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('SHEET NAME', margin + 3, y + 5.3);
  doc.text('EXACT ROW 1 COLUMN HEADERS (LEFT TO RIGHT)', margin + 36, y + 5.3);
  y += 8;

  const sheetSpecs: Array<[string, string]> = [
    [
      'Gate_Log',
      'Date | Time | Direction | Gate_Pass_No | Vehicle_No | Driver | Party | Material | Gross_kg | Tare_kg | Net_Scale_kg | Rack_Box | Batch_ID | Photo_ID | Notes',
    ],
    [
      'Purchases',
      'Date | Supplier | Material | Weight_kg | Rate_per_kg | Total | Paid | Balance | Payment_Mode | Payment_Ref | Proof_ID | Batch_ID | Rack_Box',
    ],
    [
      'Available_Stock',
      'Batch_ID | Date | Material | Rack_Box | Initial_kg | Consumed_kg | Remaining_kg | Rate_per_kg | Stock_Value | Source_Type | Gate_Pass_No | Status',
    ],
    [
      'Recovery',
      'Date | Input_Material | Input_kg | Copper_Output_kg | Recovery_Percent | Recovery_Cost | Notes',
    ],
    [
      'Sales',
      'Date | Buyer | Material | Weight_kg | Rate_per_kg | Total | Received | Balance | Payment_Mode | Payment_Ref | Proof_ID | Batch_ID | Rack_Box',
    ],
    [
      'Payments',
      'Date | Direction | Linked_Type | Party | Amount | Payment_Mode | Reference_No | Proof_Type | Proof_ID | Notes',
    ],
    ['Parties', 'Name | Type | Phone | Address | Credit_Limit | Balance'],
    [
      'Employees',
      'Employee_ID | Name | Role | Department | Phone | Joining_Date | Pay_Type | Basic_Rate | HRA_Allowance | Food_Travel | OT_Rate_Hr | PF_ESI_Ded | Advance_Balance | Bank_UPI | Status',
    ],
    [
      'Salary_Ledger',
      'Date | Salary_Month | Entry_Type | Employee_ID | Employee_Name | Role | Pay_Type | Units_Worked | Working_Days | OT_Hours | Gross_Earned | Bonus | Advance_Deducted | Other_Ded | Net_Payable | Paid_Amount | Payment_Mode | Payment_Ref | Proof_ID | Notes',
    ],
    ['Expenses', 'Date | Category | Amount | Notes | Payment_Mode | Payment_Ref | Proof_ID'],
    ['Settings', 'Key | Value  (Firm_Name, Owner, Mobile, Email, Target_Recovery_Percent, Overdue_Days)'],
  ];

  for (const [sheetName, cols] of sheetSpecs) {
    const colLines = doc.splitTextToSize(cols, contentWidth - 40) as string[];
    const rowH = Math.max(8.5, colLines.length * 4.5 + 4);
    ensureSpace(rowH);
    doc.setDrawColor(231, 229, 228);
    doc.rect(margin, y, contentWidth, rowH, 'D');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(copper.r, copper.g, copper.b);
    doc.text(sheetName, margin + 3, y + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(dark.r, dark.g, dark.b);
    doc.text(colLines, margin + 36, y + 5.5);
    y += rowH;
  }

  y += 8;
  ensureSpace(64);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(dark.r, dark.g, dark.b);
  doc.text('Automatic Financial & Inventory Formulas', margin, y);
  y += 6.5;

  const formulas: Array<[string, string]> = [
    ['Purchase / Sale Total', 'Weight_kg x Rate_per_kg'],
    ['Purchase Balance (Payable)', 'Total - Paid'],
    ['Sale Balance (Receivable)', 'Total - Received'],
    ['Recovery Percent', '(Copper_Output_kg / Input_kg) x 100   (formatted to 2 decimal places)'],
    [
      'Material Stock (kg)',
      'Purchased kg - Sold kg - Recovery Input kg (scrap) + Copper Output kg (copper)',
    ],
    ['Average Cost per kg', 'Total Purchase Cost / Total Purchased kg (running average per material)'],
    ['Cost of Goods Sold (COGS)', 'Sold kg x Average Cost per kg'],
    ['Cash Position', 'Total Received (Sales) - Total Paid (Purchases) - Total Expenses'],
    ['Estimated Profit', 'Total Sales - COGS - Total Recovery Cost - Total Expenses'],
    ['Party Balance', 'Sum of unpaid Purchase balances (Supplier) & unreceived Sale balances (Buyer)'],
  ];

  for (const [name, eq] of formulas) {
    const eqLines = doc.splitTextToSize(eq, contentWidth - 56) as string[];
    const rowH = Math.max(7.2, eqLines.length * 4.3 + 2.5);
    ensureSpace(rowH);
    doc.setDrawColor(240, 238, 236);
    doc.line(margin, y + rowH - 1.5, pageWidth - margin, y + rowH - 1.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(dark.r, dark.g, dark.b);
    doc.text(name, margin, y + 3.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(muted.r, muted.g, muted.b);
    doc.text(eqLines, margin + 54, y + 3.5);
    y += rowH;
  }

  // ==================== CHAPTER 08: CHECKLIST & TROUBLESHOOTING ====================
  y += 6;
  ensureSpace(65);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(copper.r, copper.g, copper.b);
  doc.text('CHAPTER 08', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(dark.r, dark.g, dark.b);
  doc.text('Daily Operations Checklist & Troubleshooting', margin, y);
  y += 7.5;

  const checklist = [
    {
      heading: 'Daily Closing Routine',
      body: '1) Log all scrap purchases and copper dispatches with exact weighbridge weights. 2) Record completed furnace recovery runs and verify yield vs target. 3) Enter transport, fuel, and labour expenses. 4) Open Reports > Today to download or print the Daily Ledger PDF.',
    },
    {
      heading: 'Fixing "Could not reach Google Sheet" Errors',
      body: 'Confirm your Apps Script deployment has "Who has access" set to Anyone, verify the URL ends with /exec (not /dev), and verify the Secret Token in APT Settings matches SECRET_TOKEN in Code.gs.',
    },
    {
      heading: 'Fixing Negative Stock Alerts',
      body: 'If Business Health warns of negative stock for a material, ensure exact material name spelling matches across Purchases, Recovery, and Sales (e.g., "Copper" vs "Copper Wire Scrap").',
    },
  ];

  for (const item of checklist) {
    const lines = doc.splitTextToSize(item.body, contentWidth - 6) as string[];
    const h = 5 + lines.length * 4.5 + 4;
    ensureSpace(h);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(dark.r, dark.g, dark.b);
    doc.text(item.heading, margin, y);
    y += 4.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(muted.r, muted.g, muted.b);
    doc.text(lines, margin, y);
    y += lines.length * 4.5 + 4;
  }

  doc.save(`APT_Complete_User_Guide_${getTodayISO()}.pdf`);
}
