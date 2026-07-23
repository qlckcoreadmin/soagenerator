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
    els.step1Card.classList.add("collapsed");
    els.step1SummaryBar.classList.remove("hidden");
    els.step2Card.classList.remove("hidden");
  }

  function handleStep1Edit() {
    els.step1Card.classList.remove("collapsed");
    els.step1SummaryBar.classList.add("hidden");
    els.step2Card.classList.add("hidden");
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

    // Roughly paginate: insert a page-break class every N rows so
    // html2pdf's css pagebreak mode respects the boundary cleanly.
    const ROWS_PER_PAGE = 22;

    els.docTableBody.innerHTML = rows.map((r, i) => {
      const breakClass = (i > 0 && i % ROWS_PER_PAGE === 0) ? "soa-page-break" : "";
      return `
        <tr class="${breakClass}" style="page-break-inside: avoid;">
          <td>${formatDate(r.date)}</td>
          <td>${escapeHtml(r.patientName)}</td>
          <td>${escapeHtml(r.procedures)}</td>
          <td class="num">${peso(lineCharges(r))}</td>
          <td class="num">${r.pax ?? 1}</td>
          <td class="num">${peso(r.lineTotal)}</td>
        </tr>`;
    }).join("");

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

  function exportPdf() {
    // Delegates to the browser's native print flow (equivalent to Ctrl+P),
    // so the person can "Save as PDF" using the exact print-ready layout.
    window.print();
  }

  function exportXlsx() {
    if (!currentRows.length) return;

    const header = ["Date", "Patient's Name", "Procedures", "Charges", "Pax", "Line Total"];
    const body = currentRows.map(r => [
      formatDate(r.date), r.patientName, r.procedures, lineCharges(r), r.pax ?? 1, Number(r.lineTotal) || 0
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

    els.form.addEventListener("submit", handleGenerate);
    els.exportPdfBtn.addEventListener("click", exportPdf);
    els.exportXlsxBtn.addEventListener("click", exportXlsx);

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
