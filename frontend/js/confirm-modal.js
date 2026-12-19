(function () {
  const STYLE_ID = "ncnu-confirm-modal-style";
  const BACKDROP_ID = "ncnu-confirm-modal-backdrop";

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${BACKDROP_ID} {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(47, 53, 50, 0.45);
        backdrop-filter: blur(4px);
        font-family: 'Noto Sans TC', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      #${BACKDROP_ID}[hidden] {
        display: none;
      }
      .ncnu-confirm-dialog {
        width: 100%;
        max-width: 440px;
        background: #FFFFFF;
        color: #2F3532;
        border: 1px solid #E6E2D8;
        border-radius: 18px;
        padding: 24px;
        box-shadow: 0 24px 48px rgba(47, 53, 50, 0.18);
        animation: ncnuConfirmIn 0.16s ease-out;
      }
      @keyframes ncnuConfirmIn {
        from { opacity: 0; transform: translateY(6px) scale(0.98); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .ncnu-confirm-header {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 10px;
      }
      .ncnu-confirm-badge {
        width: 32px;
        height: 32px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        font-size: 16px;
        flex-shrink: 0;
        background: #EEF3F0;
        color: #5C766B;
      }
      .ncnu-confirm-dialog.is-danger .ncnu-confirm-badge {
        background: #F9DFDD;
        color: #8F3D37;
      }
      .ncnu-confirm-title {
        margin: 0;
        flex: 1;
        font-family: 'Plus Jakarta Sans', 'Noto Sans TC', sans-serif;
        font-size: 18px;
        font-weight: 700;
        color: #2F3532;
        line-height: 1.35;
      }
      .ncnu-confirm-close {
        margin-left: auto;
        width: 28px;
        height: 28px;
        border: none;
        border-radius: 8px;
        background: transparent;
        color: #6B7570;
        font-size: 16px;
        line-height: 1;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition: background 0.15s ease, color 0.15s ease;
      }
      .ncnu-confirm-close:hover {
        background: #EEF3F0;
        color: #2F3532;
      }
      .ncnu-confirm-message {
        margin: 0 0 14px;
        font-size: 14px;
        line-height: 1.65;
        color: #555E5A;
        white-space: pre-line;
      }
      .ncnu-confirm-details {
        margin: 0 0 14px;
        padding: 12px 14px;
        border-radius: 12px;
        background: #F8F7F4;
        border: 1px solid #E6E2D8;
        font-size: 13px;
        line-height: 1.6;
        color: #2F3532;
      }
      .ncnu-confirm-detail-row {
        display: flex;
        justify-content: space-between;
        gap: 12px;
      }
      .ncnu-confirm-detail-row + .ncnu-confirm-detail-row {
        margin-top: 4px;
      }
      .ncnu-confirm-detail-label {
        color: #6B7570;
        flex-shrink: 0;
      }
      .ncnu-confirm-detail-value {
        font-weight: 700;
        text-align: right;
        word-break: break-all;
      }
      .ncnu-confirm-details.is-collapsible {
        cursor: pointer;
        outline: none;
        transition: border-color 0.15s ease, background-color 0.15s ease;
      }
      .ncnu-confirm-details.is-collapsible:hover,
      .ncnu-confirm-details.is-collapsible:focus-within,
      .ncnu-confirm-details.is-collapsible.is-expanded {
        border-color: #C7D3CC;
        background: #F4F2EC;
      }
      .ncnu-confirm-details-summary {
        margin-top: 6px;
        padding-top: 6px;
        border-top: 1px dashed #DFDBD0;
        font-size: 12.5px;
        color: #5C766B;
      }
      .ncnu-confirm-details-summary .ncnu-confirm-detail-value {
        color: #5C766B;
        font-weight: 600;
      }
      .ncnu-confirm-details-extra {
        max-height: 0;
        opacity: 0;
        overflow: hidden;
        transition: max-height 0.24s ease, opacity 0.18s ease;
      }
      .ncnu-confirm-details.is-collapsible:hover .ncnu-confirm-details-extra,
      .ncnu-confirm-details.is-collapsible:focus-within .ncnu-confirm-details-extra,
      .ncnu-confirm-details.is-collapsible.is-expanded .ncnu-confirm-details-extra {
        max-height: 260px;
        opacity: 1;
        overflow-y: auto;
        margin-top: 4px;
        padding-right: 4px;
      }
      .ncnu-confirm-details.is-collapsible:hover .ncnu-confirm-details-summary,
      .ncnu-confirm-details.is-collapsible:focus-within .ncnu-confirm-details-summary,
      .ncnu-confirm-details.is-collapsible.is-expanded .ncnu-confirm-details-summary {
        display: none;
      }
      .ncnu-confirm-warning {
        margin: 0 0 16px;
        padding: 10px 12px;
        border-radius: 10px;
        background: #FDF1F0;
        border: 1px solid #F3C6C2;
        color: #8F3D37;
        font-size: 13px;
        font-weight: 700;
        line-height: 1.5;
      }
      .ncnu-confirm-input-wrap {
        margin: 0 0 16px;
      }
      .ncnu-confirm-input-label {
        display: block;
        margin-bottom: 6px;
        font-size: 13px;
        font-weight: 700;
        color: #2F3532;
      }
      .ncnu-confirm-input {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid #D6D1C6;
        background: #F8F7F4;
        color: #2F3532;
        font-size: 14px;
        font-family: inherit;
      }
      .ncnu-confirm-input:focus {
        outline: none;
        border-color: #7F988D;
        background: #FFFFFF;
        box-shadow: 0 0 0 3px rgba(127, 152, 141, 0.18);
      }
      .ncnu-confirm-input-error {
        margin: 6px 0 0;
        font-size: 12px;
        color: #8F3D37;
        font-weight: 700;
      }
      .ncnu-confirm-actions {
        display: flex;
        justify-content: flex-end;
        gap: 10px;
        margin-top: 18px;
      }
      .ncnu-confirm-btn {
        min-height: 38px;
        padding: 8px 18px;
        border-radius: 10px;
        font-size: 14px;
        font-weight: 700;
        font-family: inherit;
        cursor: pointer;
        transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
      }
      .ncnu-confirm-btn:active {
        transform: translateY(1px);
      }
      .ncnu-confirm-btn-cancel {
        background: #F8F7F4;
        color: #555E5A;
        border: 1px solid #DCD7CC;
      }
      .ncnu-confirm-btn-cancel:hover {
        background: #EFECE5;
        color: #2F3532;
      }
      .ncnu-confirm-btn-ok {
        background: #7F988D;
        color: #FFFFFF;
        border: 1px solid #7F988D;
      }
      .ncnu-confirm-btn-ok:hover {
        background: #6D867B;
        border-color: #6D867B;
      }
      .ncnu-confirm-dialog.is-danger .ncnu-confirm-btn-ok {
        background: #B54B43;
        border-color: #B54B43;
      }
      .ncnu-confirm-dialog.is-danger .ncnu-confirm-btn-ok:hover {
        background: #9B3C35;
        border-color: #9B3C35;
      }
    `;
    document.head.appendChild(style);
  }

  function showConfirmModal(options = {}) {
    ensureStyles();

    const {
      title = "確認操作",
      message = "確定要儲存此次修改嗎？",
      confirmText = "確認修改",
      cancelText = "取消",
      variant = "primary",
      badgeText = "",
      hideCancel = false,
      details = null,
      collapsibleDetails = false,
      warningText = "",
      requireInput = null,
      showCloseButton = false,
      onConfirm = null,
    } = options;

    return new Promise((resolve) => {
      const existing = document.getElementById(BACKDROP_ID);
      if (existing) existing.remove();

      const backdrop = document.createElement("div");
      backdrop.id = BACKDROP_ID;
      backdrop.setAttribute("role", "dialog");
      backdrop.setAttribute("aria-modal", "true");

      const dialog = document.createElement("div");
      dialog.className = `ncnu-confirm-dialog${variant === "danger" ? " is-danger" : ""}`;

      const header = document.createElement("div");
      header.className = "ncnu-confirm-header";

      const badge = document.createElement("span");
      badge.className = "ncnu-confirm-badge";
      badge.textContent = badgeText || (variant === "danger" ? "!" : "?");

      const titleEl = document.createElement("h3");
      titleEl.className = "ncnu-confirm-title";
      titleEl.textContent = title;

      header.append(badge, titleEl);
      let closeBtn = null;
      if (showCloseButton) {
        closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "ncnu-confirm-close";
        closeBtn.setAttribute("aria-label", "關閉");
        closeBtn.textContent = "✕";
        header.appendChild(closeBtn);
      }
      dialog.appendChild(header);

      if (message) {
        const msgEl = document.createElement("p");
        msgEl.className = "ncnu-confirm-message";
        msgEl.textContent = message;
        dialog.appendChild(msgEl);
      }

      if (Array.isArray(details) && details.length > 0) {
        const detailsEl = document.createElement("div");
        const isCollapsible = Boolean(collapsibleDetails && details.length > 1);
        detailsEl.className = `ncnu-confirm-details${isCollapsible ? " is-collapsible" : ""}`;

        const createDetailRow = (item, extraClass = "") => {
          const row = document.createElement("div");
          row.className = `ncnu-confirm-detail-row${extraClass ? ` ${extraClass}` : ""}`;
          const lbl = document.createElement("span");
          lbl.className = "ncnu-confirm-detail-label";
          lbl.textContent = item.label || "";
          const val = document.createElement("span");
          val.className = "ncnu-confirm-detail-value";
          val.textContent = item.value ?? "-";
          row.append(lbl, val);
          return row;
        };

        if (isCollapsible) {
          detailsEl.tabIndex = 0;
          detailsEl.setAttribute("aria-expanded", "false");
          detailsEl.appendChild(createDetailRow(details[0]));

          const summaryRow = createDetailRow(
            {
              label: "其餘衝突",
              value: `另有 ${details.length - 1} 筆時段重疊（滑鼠移入查看全部）`,
            },
            "ncnu-confirm-details-summary"
          );
          detailsEl.appendChild(summaryRow);

          const extraWrap = document.createElement("div");
          extraWrap.className = "ncnu-confirm-details-extra";
          details.slice(1).forEach((item) => {
            extraWrap.appendChild(createDetailRow(item));
          });
          detailsEl.appendChild(extraWrap);

          const toggleExpanded = () => {
            const next = !detailsEl.classList.contains("is-expanded");
            detailsEl.classList.toggle("is-expanded", next);
            detailsEl.setAttribute("aria-expanded", String(next));
          };
          detailsEl.addEventListener("click", toggleExpanded);
          detailsEl.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              toggleExpanded();
            }
          });
        } else {
          details.forEach((item) => {
            detailsEl.appendChild(createDetailRow(item));
          });
        }
        dialog.appendChild(detailsEl);
      }

      if (warningText) {
        const warnEl = document.createElement("p");
        warnEl.className = "ncnu-confirm-warning";
        warnEl.textContent = warningText;
        dialog.appendChild(warnEl);
      }

      let inputEl = null;
      let inputErrorEl = null;
      if (requireInput) {
        const wrap = document.createElement("div");
        wrap.className = "ncnu-confirm-input-wrap";
        const lbl = document.createElement("label");
        lbl.className = "ncnu-confirm-input-label";
        lbl.textContent = requireInput.label || "請輸入原因";
        inputEl = document.createElement("input");
        inputEl.type = "text";
        inputEl.className = "ncnu-confirm-input";
        inputEl.placeholder = requireInput.placeholder || "";
        inputErrorEl = document.createElement("p");
        inputErrorEl.className = "ncnu-confirm-input-error";
        inputErrorEl.hidden = true;
        wrap.append(lbl, inputEl, inputErrorEl);
        dialog.appendChild(wrap);
      }

      const actions = document.createElement("div");
      actions.className = "ncnu-confirm-actions";

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "ncnu-confirm-btn ncnu-confirm-btn-cancel";
      cancelBtn.textContent = cancelText;
      if (hideCancel) cancelBtn.hidden = true;

      const okBtn = document.createElement("button");
      okBtn.type = "button";
      okBtn.className = "ncnu-confirm-btn ncnu-confirm-btn-ok";
      okBtn.textContent = confirmText;

      if (hideCancel) {
        actions.append(okBtn);
      } else {
        actions.append(cancelBtn, okBtn);
      }
      dialog.appendChild(actions);
      backdrop.appendChild(dialog);
      document.body.appendChild(backdrop);

      let settled = false;
      const cleanup = (result) => {
        if (settled) return;
        settled = true;
        document.removeEventListener("keydown", onKeyDown);
        backdrop.remove();
        resolve(result);
      };

      const handleConfirm = async () => {
        if (requireInput && inputEl) {
          const val = inputEl.value.trim();
          if (!val) {
            inputErrorEl.textContent = requireInput.requiredMessage || "此欄位不可空白。";
            inputErrorEl.hidden = false;
            inputEl.focus();
            return;
          }
          if (typeof onConfirm === "function") {
            okBtn.disabled = true;
            cancelBtn.disabled = true;
            if (closeBtn) closeBtn.disabled = true;
            const origText = okBtn.textContent;
            okBtn.textContent = "處理中...";
            try {
              await onConfirm({ confirmed: true, value: val });
            } catch (err) {
              console.error("confirm modal onConfirm error:", err);
            } finally {
              okBtn.disabled = false;
              cancelBtn.disabled = false;
              if (closeBtn) closeBtn.disabled = false;
              okBtn.textContent = origText;
            }
          }
          cleanup({ confirmed: true, value: val });
          return;
        }
        if (typeof onConfirm === "function") {
          okBtn.disabled = true;
          cancelBtn.disabled = true;
          if (closeBtn) closeBtn.disabled = true;
          const origText = okBtn.textContent;
          okBtn.textContent = "處理中...";
          try {
            await onConfirm(true);
          } catch (err) {
            console.error("confirm modal onConfirm error:", err);
          } finally {
            okBtn.disabled = false;
            cancelBtn.disabled = false;
            if (closeBtn) closeBtn.disabled = false;
            okBtn.textContent = origText;
          }
        }
        cleanup(true);
      };

      const handleCancel = () => {
        cleanup(requireInput ? { confirmed: false, value: "" } : false);
      };

      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          handleCancel();
        } else if (event.key === "Enter" && inputEl && document.activeElement === inputEl) {
          event.preventDefault();
          handleConfirm();
        }
      };

      document.addEventListener("keydown", onKeyDown);
      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) handleCancel();
      });
      cancelBtn.addEventListener("click", handleCancel);
      if (closeBtn) closeBtn.addEventListener("click", handleCancel);
      okBtn.addEventListener("click", handleConfirm);

      if (inputEl) {
        inputEl.focus();
      } else if (variant === "danger") {
        cancelBtn.focus();
      } else {
        okBtn.focus();
      }
    });
  }

  function showChoiceModal(options = {}) {
    ensureStyles();
    const {
      title = "請選擇調整範圍",
      message = "",
      details = null,
      collapsibleDetails = false,
      choices = [],
      showCloseButton = false,
      onSelect = null,
    } = options;

    return new Promise((resolve) => {
      const existing = document.getElementById(BACKDROP_ID);
      if (existing) existing.remove();

      const backdrop = document.createElement("div");
      backdrop.id = BACKDROP_ID;
      backdrop.setAttribute("role", "dialog");
      backdrop.setAttribute("aria-modal", "true");

      const dialog = document.createElement("div");
      dialog.className = "ncnu-confirm-dialog";
      dialog.style.maxWidth = "480px";

      const header = document.createElement("div");
      header.className = "ncnu-confirm-header";
      const badge = document.createElement("span");
      badge.className = "ncnu-confirm-badge";
      badge.textContent = "?";
      const titleEl = document.createElement("h3");
      titleEl.className = "ncnu-confirm-title";
      titleEl.textContent = title;
      header.append(badge, titleEl);
      let choiceCloseBtn = null;
      if (showCloseButton) {
        choiceCloseBtn = document.createElement("button");
        choiceCloseBtn.type = "button";
        choiceCloseBtn.className = "ncnu-confirm-close";
        choiceCloseBtn.setAttribute("aria-label", "關閉");
        choiceCloseBtn.textContent = "✕";
        header.appendChild(choiceCloseBtn);
      }
      dialog.appendChild(header);

      if (message) {
        const msgEl = document.createElement("p");
        msgEl.className = "ncnu-confirm-message";
        msgEl.textContent = message;
        dialog.appendChild(msgEl);
      }

      if (Array.isArray(details) && details.length > 0) {
        const detailsEl = document.createElement("div");
        const isCollapsible = Boolean(collapsibleDetails && details.length > 1);
        detailsEl.className = `ncnu-confirm-details${isCollapsible ? " is-collapsible" : ""}`;

        const createDetailRow = (item, extraClass = "") => {
          const row = document.createElement("div");
          row.className = `ncnu-confirm-detail-row${extraClass ? ` ${extraClass}` : ""}`;
          const lbl = document.createElement("span");
          lbl.className = "ncnu-confirm-detail-label";
          lbl.textContent = item.label || "";
          const val = document.createElement("span");
          val.className = "ncnu-confirm-detail-value";
          val.textContent = item.value ?? "-";
          row.append(lbl, val);
          return row;
        };

        if (isCollapsible) {
          detailsEl.tabIndex = 0;
          detailsEl.setAttribute("aria-expanded", "false");
          detailsEl.appendChild(createDetailRow(details[0]));

          const summaryRow = createDetailRow(
            {
              label: "其餘衝突",
              value: `另有 ${details.length - 1} 筆時段重疊（滑鼠移入查看全部）`,
            },
            "ncnu-confirm-details-summary"
          );
          detailsEl.appendChild(summaryRow);

          const extraWrap = document.createElement("div");
          extraWrap.className = "ncnu-confirm-details-extra";
          details.slice(1).forEach((item) => {
            extraWrap.appendChild(createDetailRow(item));
          });
          detailsEl.appendChild(extraWrap);

          const toggleExpanded = () => {
            const next = !detailsEl.classList.contains("is-expanded");
            detailsEl.classList.toggle("is-expanded", next);
            detailsEl.setAttribute("aria-expanded", String(next));
          };
          detailsEl.addEventListener("click", toggleExpanded);
          detailsEl.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              toggleExpanded();
            }
          });
        } else {
          details.forEach((item) => {
            detailsEl.appendChild(createDetailRow(item));
          });
        }
        dialog.appendChild(detailsEl);
      }

      const actions = document.createElement("div");
      actions.className = "ncnu-confirm-actions";
      actions.style.flexWrap = "wrap";

      let settled = false;
      const cleanup = (val) => {
        if (settled) return;
        settled = true;
        document.removeEventListener("keydown", onKeyDown);
        backdrop.remove();
        resolve(val);
      };

      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          cleanup("cancel");
        }
      };

      const choiceButtons = [];
      choices.forEach((ch) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = ch.variant === "cancel"
          ? "ncnu-confirm-btn ncnu-confirm-btn-cancel"
          : "ncnu-confirm-btn ncnu-confirm-btn-ok";
        if (ch.variant === "secondary") {
          btn.style.background = "#EEF3F0";
          btn.style.color = "#324A3E";
          btn.style.borderColor = "#C3D8CD";
        }
        btn.textContent = ch.label;
        btn.addEventListener("click", async () => {
          if (ch.value !== "cancel" && typeof onSelect === "function") {
            choiceButtons.forEach((b) => { b.disabled = true; });
            if (choiceCloseBtn) choiceCloseBtn.disabled = true;
            const origText = btn.textContent;
            btn.textContent = "處理中...";
            try {
              await onSelect(ch.value);
            } catch (err) {
              console.error("choice modal onSelect error:", err);
            } finally {
              choiceButtons.forEach((b) => { b.disabled = false; });
              if (choiceCloseBtn) choiceCloseBtn.disabled = false;
              btn.textContent = origText;
            }
          }
          cleanup(ch.value);
        });
        choiceButtons.push(btn);
        actions.appendChild(btn);
      });

      dialog.appendChild(actions);
      backdrop.appendChild(dialog);
      document.body.appendChild(backdrop);

      document.addEventListener("keydown", onKeyDown);
      if (choiceCloseBtn) choiceCloseBtn.addEventListener("click", () => cleanup("cancel"));
      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) cleanup("cancel");
      });
    });
  }

  window.showConfirmModal = showConfirmModal;
  window.showChoiceModal = showChoiceModal;
})();
