/* =========================================================
   gsheet-api.js
   Thin client for the Google Apps Script web app that serves
   SOA data out of the "RAW DATA" Google Sheet.

   Deploy Code.gs as a Web App (Execute as: Me, Access: Anyone)
   and paste the resulting /exec URL below.
   ========================================================= */

const GSheetAPI = (() => {

  // TODO: paste your Apps Script Web App /exec URL here after deployment.
  const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzHAsK6ciYbqa718-G4TA3FP5Y0x9l_kHB_wNyxGITZmcdguVQfEB9-_cM3lSm-dtWEXA/exec";

  async function callApi(params) {
    const url = new URL(APPS_SCRIPT_URL);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, value);
      }
    });

    const response = await fetch(url.toString(), { method: "GET" });

    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`);
    }

    const json = await response.json();

    if (json.status && json.status !== "ok") {
      throw new Error(json.message || "The API returned an error.");
    }

    return json;
  }

  /**
   * Fetch the list of partner names for the dropdown.
   * Returns: string[]
   */
  async function getPartners() {
    const json = await callApi({ action: "partners" });
    return json.data || [];
  }

  /**
   * Fetch matched SOA line items for a partner + date range.
   * Returns: { date, patientName, procedures, pax, lineTotal }[]
   */
  async function getSoaData(partner, from, to) {
    const json = await callApi({ action: "soaData", partner, from, to });
    return json.data || [];
  }

  return { getPartners, getSoaData, APPS_SCRIPT_URL };
})();
