(() => {
  if (window.__rmpAdminTableControlsBooted) return;
  window.__rmpAdminTableControlsBooted = true;

  function injectStyle() {
    if (document.getElementById("rmpAdminTableControlsStyle")) return;
    const st = document.createElement("style");
    st.id = "rmpAdminTableControlsStyle";
    st.textContent = [
      ".rmp-admin-table-controls{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:0 0 12px}",
      ".rmp-admin-table-controls .rmp-tc-left{display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex:1 1 280px}",
      ".rmp-admin-table-controls input,.rmp-admin-table-controls select{height:36px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:#0d0f1c;color:#edf0ff;padding:0 12px;font-size:13px;outline:none}",
      ".rmp-admin-table-controls input{min-width:210px;flex:1 1 220px;max-width:360px}",
      ".rmp-admin-table-controls input:focus,.rmp-admin-table-controls select:focus{border-color:#7a74ff;box-shadow:0 0 0 3px rgba(122,116,255,.14)}",
      ".rmp-admin-table-controls input::placeholder{color:#7c85a6}",
      ".rmp-tc-pager{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 4px 2px;border-top:1px solid rgba(255,255,255,.06);margin-top:8px;font-size:12px;color:#8e97b8}",
      ".rmp-tc-pager-btns{display:flex;align-items:center;gap:6px}",
      ".rmp-tc-btn{height:30px;padding:0 10px;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.03);color:#dce2fa;font-size:12px;font-weight:600;cursor:pointer}",
      ".rmp-tc-btn:hover:not(:disabled){border-color:rgba(122,116,255,.5);background:rgba(122,116,255,.16);color:#fff}",
      ".rmp-tc-btn:disabled{opacity:.35;cursor:not-allowed}"
    ].join("");
    document.head.appendChild(st);
  }

  function parseDate(text = "") {
    const raw = String(text || "").trim();
    if (!raw) return 0;
    const direct = Date.parse(raw);
    if (Number.isFinite(direct)) return direct;
    const mmddyyyy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (mmddyyyy) {
      const [, m, d, y] = mmddyyyy;
      const dt = Date.parse(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
      return Number.isFinite(dt) ? dt : 0;
    }
    return 0;
  }

  function getCellText(row, index = 0) {
    const cells = row.querySelectorAll("td");
    return String(cells[index]?.textContent || "").trim();
  }

  function attachControls(tableWrap) {
    if (!tableWrap || tableWrap.dataset.rmpCtlDone === "1" || tableWrap.dataset.noControls === "1") return;
    const table = tableWrap.querySelector("table");
    const tbody = tableWrap.querySelector("tbody");
    if (!table || !tbody) return;
    tableWrap.dataset.rmpCtlDone = "1";

    const controls = document.createElement("div");
    controls.className = "rmp-admin-table-controls";
    controls.innerHTML = [
      '<div class="rmp-tc-left">',
      '<input type="search" placeholder="Filter table rows..." aria-label="Filter table rows">',
      '<select aria-label="Sort table rows">',
      '<option value="default">Default Order</option>',
      '<option value="latest">Latest</option>',
      '<option value="oldest">Oldest</option>',
      '<option value="asc">A–Z</option>',
      '<option value="desc">Z–A</option>',
      "</select>",
      '<select aria-label="Rows per page" class="rmp-tc-size">',
      '<option value="20">20 / page</option>',
      '<option value="50">50 / page</option>',
      '<option value="100">100 / page</option>',
      '<option value="9999">All</option>',
      "</select>",
      "</div>",
      '<div class="rmp-tc-count" style="font-size:12px;color:#8e97b8;"></div>'
    ].join("");
    tableWrap.parentNode.insertBefore(controls, tableWrap);

    const pager = document.createElement("div");
    pager.className = "rmp-tc-pager";
    pager.innerHTML = [
      '<span class="rmp-tc-range"></span>',
      '<div class="rmp-tc-pager-btns">',
      '<button type="button" class="rmp-tc-btn rmp-tc-prev">Previous</button>',
      '<span class="rmp-tc-page" style="padding:0 6px;"></span>',
      '<button type="button" class="rmp-tc-btn rmp-tc-next">Next</button>',
      "</div>"
    ].join("");
    tableWrap.parentNode.insertBefore(pager, tableWrap.nextSibling);

    const search = controls.querySelector("input");
    const sort = controls.querySelector("select:not(.rmp-tc-size)");
    const sizeSel = controls.querySelector(".rmp-tc-size");
    const countEl = controls.querySelector(".rmp-tc-count");
    const rangeEl = pager.querySelector(".rmp-tc-range");
    const pageEl = pager.querySelector(".rmp-tc-page");
    const prevBtn = pager.querySelector(".rmp-tc-prev");
    const nextBtn = pager.querySelector(".rmp-tc-next");

    const colCount = Math.max(1, table.querySelectorAll("thead th").length || 1);
    const emptyRow = () => `<tr><td colspan="${colCount}" class="empty" style="text-align:center;padding:24px;color:#8e97b8;">No matching records.</td></tr>`;

    let baseRows = [];
    let currentPage = 1;
    let applying = false;
    let pending = false;
    let observer = null;

    function refreshBaseRows() {
      baseRows = Array.from(tbody.querySelectorAll("tr")).filter(
        (row) => !row.querySelector(".empty") && !row.dataset.rmpEmpty
      );
    }

    function apply() {
      if (applying) {
        pending = true;
        return;
      }
      applying = true;

      const q = String(search.value || "").trim().toLowerCase();
      const mode = String(sort.value || "default");
      const pageSize = Math.max(1, Number(sizeSel.value || 20));
      let rows = [...baseRows];

      if (q) {
        rows = rows.filter((row) => String(row.textContent || "").toLowerCase().includes(q));
      }

      if (mode === "asc") {
        rows.sort((a, b) => getCellText(a, 0).localeCompare(getCellText(b, 0)));
      } else if (mode === "desc") {
        rows.sort((a, b) => getCellText(b, 0).localeCompare(getCellText(a, 0)));
      } else if (mode === "oldest") {
        rows.sort((a, b) => parseDate(getCellText(a, 0)) - parseDate(getCellText(b, 0)));
      } else if (mode === "latest") {
        rows.sort((a, b) => parseDate(getCellText(b, 0)) - parseDate(getCellText(a, 0)));
      }

      const total = rows.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      if (currentPage > totalPages) currentPage = totalPages;
      const startIdx = (currentPage - 1) * pageSize;
      const pageRows = rows.slice(startIdx, startIdx + pageSize);

      if (observer) observer.disconnect();
      if (!total) {
        tbody.innerHTML = emptyRow();
        const tr = tbody.querySelector("tr");
        if (tr) tr.dataset.rmpEmpty = "1";
      } else {
        tbody.innerHTML = "";
        pageRows.forEach((row) => tbody.appendChild(row));
      }
      if (observer) observer.observe(tbody, { childList: true });

      countEl.textContent = `${total} ${total === 1 ? "record" : "records"}`;
      if (total <= pageSize) {
        pager.style.display = "none";
      } else {
        pager.style.display = "flex";
        rangeEl.textContent = `Showing ${startIdx + 1}–${Math.min(startIdx + pageSize, total)} of ${total}`;
        pageEl.textContent = `Page ${currentPage} of ${totalPages}`;
        prevBtn.disabled = currentPage <= 1;
        nextBtn.disabled = currentPage >= totalPages;
      }

      applying = false;
      if (pending) {
        pending = false;
        setTimeout(apply, 0);
      }
    }

    search.addEventListener("input", () => { currentPage = 1; apply(); });
    sort.addEventListener("change", () => { currentPage = 1; apply(); });
    sizeSel.addEventListener("change", () => { currentPage = 1; apply(); });
    prevBtn.addEventListener("click", () => { if (currentPage > 1) { currentPage -= 1; apply(); } });
    nextBtn.addEventListener("click", () => { currentPage += 1; apply(); });

    observer = new MutationObserver(() => {
      if (applying) return;
      refreshBaseRows();
      apply();
    });
    observer.observe(tbody, { childList: true });

    refreshBaseRows();
    apply();
  }

  function boot() {
    injectStyle();
    document.querySelectorAll(".table-wrap").forEach(attachControls);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
