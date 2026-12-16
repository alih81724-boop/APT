import { jsPDF } from 'jspdf';
import { AppSettings } from '../types';

export function downloadFreeHostingGuidePdf(settings: AppSettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > 280) {
      doc.addPage();
      y = 18;
    }
  };

  // Top Header Band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 42, 'F');
  doc.setFillColor(234, 88, 12);
  doc.rect(0, 40, pageWidth, 2, 'F');

  doc.setTextColor(251, 191, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('APT — ARSH PRIME TRADING  |  PERMANENT ZERO-COST DEPLOYMENT GUIDE', margin, 14);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text('100% Free Forever Hosting Guide', margin, 25);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Prepared for ${settings.owner} (${settings.email})  ·  No Credit Card Required`,
    margin,
    34
  );

  y = 52;

  const drawSectionHeading = (num: string, title: string, accent: [number, number, number]) => {
    ensureSpace(18);
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.roundedRect(margin, y, 7, 7, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(num, margin + 3.5, y + 5, { align: 'center' });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text(title, margin + 10, y + 5.3);
    y += 11;
  };

  const drawParagraph = (text: string, indent = 0) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(text, contentWidth - indent) as string[];
    ensureSpace(lines.length * 4.8 + 3);
    doc.text(lines, margin + indent, y);
    y += lines.length * 4.8 + 2.5;
  };

  const drawStep = (label: string, text: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    const full = `${label}  ${text}`;
    const lines = doc.splitTextToSize(full, contentWidth - 4) as string[];
    ensureSpace(lines.length * 4.8 + 2.5);
    doc.text(label, margin + 3, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const bodyLines = doc.splitTextToSize(text, contentWidth - 20) as string[];
    doc.text(bodyLines, margin + 19, y);
    y += Math.max(1, bodyLines.length) * 4.8 + 2;
  };

  // Intro Callout Box
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(margin, y, contentWidth, 22, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(6, 95, 70);
  doc.text('Why APT Can Stay 100% Free Forever Under Your Own Email Account', margin + 4, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const introLines = doc.splitTextToSize(
    'APT is a pure static web app with zero backend servers to rent. All your business records live permanently in your own Google Sheet inside your Google Drive, while the app files are pre-configured (vercel.json, netlify.toml, public/_redirects) for free forever static hosting.',
    contentWidth - 8
  ) as string[];
  doc.text(introLines, margin + 4, y + 12.5);
  y += 28;

  // Section 1: Cloudflare Pages
  drawSectionHeading('1', 'Recommended: Host Free Forever on Cloudflare Pages (No Card Needed)', [234, 88, 12]);
  drawParagraph(
    'Cloudflare Pages offers unlimited free bandwidth, automatic HTTPS, and no credit card requirement—ideal for keeping APT live forever under your own email account.'
  );
  drawStep('Step 1:', `Export/Download the APT project ZIP from AI Studio (or push to a free GitHub account created with ${settings.email}).`);
  drawStep('Step 2:', `Create a free account at dash.cloudflare.com using ${settings.email}.`);
  drawStep('Step 3:', 'Open "Workers & Pages" -> Click "Create" -> Select "Pages".');
  drawStep('Step 4:', 'Connect your GitHub repository (Build command: npm run build  |  Build output directory: dist) OR run "npm install && npm run build" once and upload the dist/ folder directly.');
  drawStep('Step 5:', 'Click "Save and Deploy". You get a permanent free HTTPS link like https://apt-arsh-prime.pages.dev.');
  y += 2;

  // Section 2: Vercel & Netlify
  drawSectionHeading('2', 'Alternative Free Hosts: Vercel or Netlify (Pre-Configured)', [37, 99, 235]);
  drawStep('Vercel:', `Sign in at vercel.com with ${settings.email} -> Import your GitHub repo -> Click Deploy. vercel.json is already configured.`);
  drawStep('Netlify:', `Sign in at app.netlify.com with ${settings.email} -> Drag & drop the built dist/ folder onto Netlify Drop or connect GitHub. netlify.toml is already configured.`);
  y += 2;

  // Section 3: Permanent Google Sheet Sync
  drawSectionHeading('3', 'Keep Your Google Sheet Synced Permanently From Any Free URL', [5, 150, 105]);
  drawParagraph(
    'Option A — Google Apps Script Web App (Easiest, works on any free host with zero OAuth domain setup):'
  );
  drawStep('1.', `Open your APT Google Sheet in Google Drive (${settings.email}) and click Extensions -> Apps Script.`);
  drawStep('2.', 'In APT, open Settings -> Advanced: Apps Script Web App Connection -> click "Copy Apps Script Code" and paste it into Code.gs.');
  drawStep('3.', 'Set your SECRET_TOKEN, click Deploy -> New deployment -> Web App (Execute as: Me, Who has access: Anyone).');
  drawStep('4.', 'Paste the deployed Web App URL and Secret Token into APT Settings (or add VITE_APPS_SCRIPT_URL and VITE_APPS_SCRIPT_TOKEN in Cloudflare/Vercel environment variables for automatic login).');
  y += 1.5;
  drawParagraph(
    'Option B — Direct Google Sign-In on Your New Free URL:'
  );
  drawStep('1.', 'Open Firebase Console -> Authentication -> Settings -> Authorized domains.');
  drawStep('2.', 'Click "Add domain" and enter your new free domain (e.g., apt-arsh-prime.pages.dev).');
  y += 2;

  // Section 4: Install on Phone (PWA)
  drawSectionHeading('4', 'Install APT as a Mobile App on Your Phone (PWA Ready)', [124, 58, 237]);
  drawStep('Android:', 'Open your live APT HTTPS URL in Google Chrome -> tap "Install App" in the top bar (or Chrome menu -> Install app).');
  drawStep('iPhone:', 'Open your live APT HTTPS URL in Safari -> tap Share -> tap "Add to Home Screen".');
  drawParagraph(
    'Once installed, APT opens full-screen from your phone home screen with its custom copper shield icon and caches the interface for instant loading.'
  );

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 286, pageWidth - margin, 286);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${settings.firmName}  ·  ${settings.owner} (${settings.mobile})  ·  Free Forever Hosting Guide`,
      margin,
      291
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, 291, { align: 'right' });
  }

  doc.save('APT-Free-Forever-Hosting-Guide.pdf');
}
