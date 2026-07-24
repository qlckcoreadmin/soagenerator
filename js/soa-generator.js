/* =========================================================
   soa-generator.js
   Drives the Reporting → SOA Generator page: loads partners,
   fetches matching rows, renders the letterhead preview, and
   exports to PDF / XLSX.
   ========================================================= */

const SoaGenerator = (() => {

  let currentRows = [];   // last fetched + rendered line items
  let currentMeta = {};   // filter values used for the current preview
  let companyFullName = ""; // Step 1 value, used as the printed "Company Name"

  const els = {};

  function cacheEls() {
    els.step1Card = document.getElementById("step1Card");
    els.companyName = document.getElementById("fCompanyName");
    els.step1ContinueBtn = document.getElementById("step1ContinueBtn");
    els.step1Hint = document.getElementById("step1Hint");
    els.step1SummaryBar = document.getElementById("step1SummaryBar");
    els.step1SummaryValue = document.getElementById("step1SummaryValue");
    els.step2Card = document.getElementById("step2Card");

    els.form = document.getElementById("soaFilterForm");
    els.partner = document.getElementById("fPartner");
    els.from = document.getElementById("fFrom");
    els.to = document.getElementById("fTo");
    els.statementNo = document.getElementById("fStatementNo");
    els.customerId = document.getElementById("fCustomerId");
    els.dueDate = document.getElementById("fDueDate");
    els.excess = document.getElementById("fExcess");
    els.generateBtn = document.getElementById("generateBtn");
    els.filterStatus = document.getElementById("filterStatus");

    els.loadingCard = document.getElementById("loadingCard");
    els.emptyCard = document.getElementById("emptyCard");
    els.resultCard = document.getElementById("resultCard");
    els.resultSummary = document.getElementById("resultSummary");

    els.docDate = document.getElementById("docDate");
    els.docStatementNo = document.getElementById("docStatementNo");
    els.docPartnerName = document.getElementById("docPartnerName");
    els.docCustomerId = document.getElementById("docCustomerId");
    els.docDueDate = document.getElementById("docDueDate");
    els.docTableBody = document.getElementById("docTableBody");
    els.docNewCharges = document.getElementById("docNewCharges");
    els.docExcess = document.getElementById("docExcess");
    els.docTotal = document.getElementById("docTotal");
    els.docCurrentBalance = document.getElementById("docCurrentBalance");
    els.docSignatureImg = document.getElementById("docSignatureImg");

    els.withSign = document.getElementById("withSignCheckbox");
    els.exportPdfBtn = document.getElementById("exportPdfBtn");
    els.exportXlsxBtn = document.getElementById("exportXlsxBtn");

    els.soaTemplate = document.getElementById("soa-template");
    els.orientationToggleBtn = document.getElementById("orientationToggleBtn");
    els.orientationIcon = document.getElementById("orientationIcon");

    els.downloadMenu = document.getElementById("downloadMenu");
    els.downloadReportBtn = document.getElementById("downloadReportBtn");
    els.downloadMenuPanel = document.getElementById("downloadMenuPanel");
  }

  function peso(amount) {
    const n = Number(amount) || 0;
    return "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatDate(d) {
    if (!d) return "—";
    const date = (d instanceof Date) ? d : new Date(d);
    if (isNaN(date.getTime())) return String(d);
    return date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" });
  }

  async function loadPartners() {
    els.partner.innerHTML = `<option value="">Loading partners…</option>`;
    try {
      const partners = await GSheetAPI.getPartners();
      if (!partners.length) {
        els.partner.innerHTML = `<option value="">No partners configured</option>`;
        return;
      }
      els.partner.innerHTML = `<option value="">Select a partner…</option>` +
        partners.map(p => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");
    } catch (err) {
      els.partner.innerHTML = `<option value="">Failed to load partners</option>`;
      els.filterStatus.textContent = "Couldn't load partner list — check the Apps Script URL in gsheet-api.js.";
    }
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, s => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[s]));
  }

  function setState(state) {
    // state: 'idle' | 'loading' | 'empty' | 'result'
    els.loadingCard.classList.toggle("hidden", state !== "loading");
    els.emptyCard.classList.toggle("hidden", state !== "empty");
    els.resultCard.classList.toggle("hidden", state !== "result");
  }

  /* ---------------- Step 1 / Step 2 flow ---------------- */

  // Smoothly grows a collapsed step panel back to its natural height.
  // Panels stay display:none ("hidden") while collapsed so their fields
  // are unfocusable/unreachable by screen readers; we drop that first,
  // force a reflow so the 0fr resting state is registered, then release
  // "collapsed" on the next frame so the browser animates 0fr -> 1fr.
  function expandStep(el) {
    el.classList.remove("hidden");
    void el.offsetHeight;
    requestAnimationFrame(() => el.classList.remove("collapsed"));
  }

  // Smoothly shrinks a step panel to nothing, then re-hides it with
  // display:none once the animation finishes so it's fully removed
  // from layout, tab order, and the accessibility tree.
  function collapseStep(el) {
    el.classList.add("collapsed");
    const onEnd = (e) => {
      if (e.target !== el || e.propertyName !== "grid-template-rows") return;
      el.removeEventListener("transitionend", onEnd);
      el.classList.add("hidden");
    };
    el.addEventListener("transitionend", onEnd);
  }

  function handleStep1Continue() {
    const name = els.companyName.value.trim();
    if (!name) {
      els.step1Hint.textContent = "Please enter the company's full name.";
      els.companyName.focus();
      return;
    }
    els.step1Hint.textContent = "";
    companyFullName = name;

    els.step1SummaryValue.textContent = companyFullName;
    collapseStep(els.step1Card);
    expandStep(els.step1SummaryBar);
    expandStep(els.step2Card);
  }

  function handleStep1Edit() {
    expandStep(els.step1Card);
    collapseStep(els.step1SummaryBar);
    collapseStep(els.step2Card);
    els.companyName.focus();
    // Editing the company invalidates whatever preview is on screen.
    setState("idle");
  }

  /* ---------------- Signature visibility ---------------- */

  function updateSignatureVisibility() {
    if (!els.docSignatureImg) return;
    els.docSignatureImg.classList.toggle("sig-hidden", !els.withSign.checked);
  }

  async function handleGenerate(e) {
    e.preventDefault();

    if (!companyFullName) {
      els.filterStatus.textContent = "Please complete Step 1 (company name) first.";
      return;
    }

    const partner = els.partner.value;
    const from = els.from.value;
    const to = els.to.value;

    if (!partner || !from || !to) {
      els.filterStatus.textContent = "Partner and date range are required.";
      return;
    }
    if (new Date(from) > new Date(to)) {
      els.filterStatus.textContent = "'Date from' must be before 'Date to'.";
      return;
    }

    els.filterStatus.textContent = "";
    els.generateBtn.disabled = true;
    setState("loading");

    // Every fresh generate starts with the e-sign unchecked.
    els.withSign.checked = false;
    updateSignatureVisibility();

    try {
      const rows = await GSheetAPI.getSoaData(partner, from, to);

      currentMeta = {
        partner,
        from, to,
        statementNo: els.statementNo.value.trim(),
        customerId: els.customerId.value.trim(),
        dueDate: els.dueDate.value,
        excess: parseFloat(els.excess.value) || 0
      };

      if (!rows || rows.length === 0) {
        currentRows = [];
        setState("empty");
        return;
      }

      currentRows = rows;
      renderPreview(rows, currentMeta);
      setState("result");
    } catch (err) {
      els.filterStatus.textContent = "Error: " + err.message;
      setState("idle");
    } finally {
      els.generateBtn.disabled = false;
    }
  }

  function lineCharges(r) {
    // "Charges" is the per-pax rate; lineTotal = charges × pax. Pax is
    // effectively always 1 for this ledger, but the math holds either way.
    const pax = Number(r.pax) || 1;
    return (Number(r.lineTotal) || 0) / pax;
  }

  function renderPreview(rows, meta) {
    els.docDate.textContent = formatDate(new Date());
    els.docStatementNo.textContent = meta.statementNo || "—";
    els.docPartnerName.textContent = companyFullName || meta.partner;
    els.docCustomerId.textContent = meta.customerId || "—";
    els.docDueDate.textContent = meta.dueDate ? formatDate(meta.dueDate) : "—";

    // Let the table flow continuously across printed pages: the table
    // header repeats on each page (see the print stylesheet) instead of
    // forcing a break every fixed number of rows, so the list never gets
    // cut mid-page or restarts with an inconsistent gap.
    els.docTableBody.innerHTML = rows.map((r) => `
        <tr style="page-break-inside: avoid; break-inside: avoid;">
          <td>${formatDate(r.date)}</td>
          <td>${escapeHtml(r.patientName)}</td>
          <td>${escapeHtml(r.procedures)}</td>
          <td class="num">${peso(lineCharges(r))}</td>
        </tr>`).join("");

    const newCharges = rows.reduce((sum, r) => sum + (Number(r.lineTotal) || 0), 0);
    const excess = Number(meta.excess) || 0;
    const totalBalanceDue = newCharges - excess;

    els.docNewCharges.textContent = peso(newCharges);
    els.docExcess.textContent = excess ? "– " + peso(excess) : peso(0);
    els.docTotal.textContent = peso(totalBalanceDue);
    els.docCurrentBalance.textContent = peso(totalBalanceDue);
    
    // Also update the final balance display (for last page)
    const docCurrentBalanceDisplay = document.getElementById("docCurrentBalanceDisplay");
    if (docCurrentBalanceDisplay) {
      docCurrentBalanceDisplay.textContent = peso(totalBalanceDue);
    }

    els.resultSummary.textContent =
      `${rows.length} line item${rows.length === 1 ? "" : "s"} · ${meta.partner} · ${formatDate(meta.from)} – ${formatDate(meta.to)}`;
  }

  /* ---------------- Orientation toggle (portrait / landscape) ---------------- */

  let orientation = "portrait";

  const ORIENTATION_ICONS = {
    portrait: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="6" y="2.5" width="12" height="19" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M11 18.2h2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    landscape: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="2.5" y="6" width="19" height="12" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M18.2 11v2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`
  };

  function getOrientationStyleTag() {
    let tag = document.getElementById("printOrientationStyle");
    if (!tag) {
      tag = document.createElement("style");
      tag.id = "printOrientationStyle";
      document.head.appendChild(tag);
    }
    return tag;
  }

  function applyOrientation(next) {
    orientation = next;
    const isLandscape = orientation === "landscape";

    els.soaTemplate.classList.toggle("orientation-landscape", isLandscape);
    els.orientationIcon.innerHTML = ORIENTATION_ICONS[orientation];

    const nextLabel = isLandscape ? "Switch to portrait" : "Switch to landscape";
    els.orientationToggleBtn.setAttribute("aria-label", nextLabel);
    els.orientationToggleBtn.title = nextLabel;

    // Narrow top margin (0.5in) on the @page rule itself so it repeats on
    // every printed page, not just the first — a block's own padding-top
    // only applies once, before its first line, not at each page break.
    getOrientationStyleTag().textContent =
      `@media print { @page { size: A4 ${orientation}; margin: 0.5in 0 0 0; } }`;
  }

  function toggleOrientation() {
    applyOrientation(orientation === "portrait" ? "landscape" : "portrait");
  }

  /* ---------------- Download Report dropdown ---------------- */

  function setDownloadMenuOpen(open) {
    els.downloadMenu.classList.toggle("open", open);
    els.downloadReportBtn.setAttribute("aria-expanded", String(open));
  }

  function toggleDownloadMenu() {
    setDownloadMenuOpen(!els.downloadMenu.classList.contains("open"));
  }

  function exportPdf() {
    // Delegates to the browser's native print flow (equivalent to Ctrl+P),
    // so the person can "Save as PDF" using the exact print-ready layout.
    window.print();
  }

  function exportXlsx() {
    if (!currentRows.length) return;

    const header = ["Date", "Patient's Name", "Procedures", "Charges"];
    const body = currentRows.map(r => [
      formatDate(r.date), r.patientName, r.procedures, lineCharges(r)
    ]);

    const newCharges = currentRows.reduce((sum, r) => sum + (Number(r.lineTotal) || 0), 0);
    const excess = Number(currentMeta.excess) || 0;
    const totalBalanceDue = newCharges - excess;

    const metaRows = [
      ["Statement of Account"],
      ["Date", formatDate(new Date())],
      ["Company Name", companyFullName || currentMeta.partner],
      ["Statement #", currentMeta.statementNo || ""],
      ["Customer ID", currentMeta.customerId || ""],
      ["Payment Due Date", currentMeta.dueDate ? formatDate(currentMeta.dueDate) : ""],
      [],
      header,
      ...body,
      [],
      ["", "", "", "", "New Charges", newCharges],
      ["", "", "", "", "Excess Payment", -excess],
      ["", "", "", "", "Total Balance Due", totalBalanceDue],
      ["", "", "", "", "Account Current Balance", totalBalanceDue]
    ];

    const ws = XLSX.utils.aoa_to_sheet(metaRows);
    ws["!cols"] = [{ wch: 12 }, { wch: 26 }, { wch: 26 }, { wch: 12 }, { wch: 8 }, { wch: 14 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "SOA");

    const filenameSafe = (currentMeta.statementNo || `SOA-${currentMeta.partner}`).replace(/[^\w\-]+/g, "_");
    XLSX.writeFile(wb, `${filenameSafe}.xlsx`);
  }

  function init() {
    cacheEls();
    loadPartners();

    els.step1ContinueBtn.addEventListener("click", handleStep1Continue);
    els.step1SummaryBar.addEventListener("click", handleStep1Edit);
    els.companyName.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleStep1Continue();
      }
    });

    els.withSign.addEventListener("change", updateSignatureVisibility);

    applyOrientation("portrait");
    els.orientationToggleBtn.addEventListener("click", toggleOrientation);

    els.downloadReportBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDownloadMenu();
    });
    document.addEventListener("click", (e) => {
      if (!els.downloadMenu.contains(e.target)) setDownloadMenuOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setDownloadMenuOpen(false);
    });

    els.form.addEventListener("submit", handleGenerate);
    els.exportPdfBtn.addEventListener("click", () => { setDownloadMenuOpen(false); exportPdf(); });
    els.exportXlsxBtn.addEventListener("click", () => { setDownloadMenuOpen(false); exportXlsx(); });

    // Ctrl+P / Cmd+P triggers the print dialog
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "p") {
        e.preventDefault();
        exportPdf();
      }
    });
  }

  return { init };
})();
