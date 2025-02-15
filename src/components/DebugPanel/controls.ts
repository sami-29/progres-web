import DebugService from "../../lib/DebugService";

export function setupPanelControls() {
  const debug = DebugService.getInstance();
  const panel = document.getElementById("debug-panel");
  const toggleBtn = document.getElementById("toggle-debug");
  const clearBtn = document.getElementById("clear-logs");
  const closeBtn = document.getElementById("close-panel");
  const tabs = document.querySelectorAll("[data-panel]");
  const panels = {
    logs: document.getElementById("logs-panel"),
    network: document.getElementById("network-panel"),
    performance: document.getElementById("performance-panel"),
  };

  let isVisible = false;

  function showPanel(panelId: string) {
    Object.entries(panels).forEach(([id, element]) => {
      if (element) {
        element.classList.toggle("hidden", id !== panelId);
      }
    });

    tabs.forEach((tab) => {
      tab.classList.toggle(
        "tab-active",
        tab.getAttribute("data-panel") === panelId
      );
    });
  }

  toggleBtn?.addEventListener("click", () => {
    if (!panel) return;
    const isHidden = panel.style.display === "none";
    if (isHidden) {
      panel.style.display = "";
      // Reset position to bottom-right if not already positioned
      if (!panel.style.left && !panel.style.top) {
        panel.style.removeProperty("left");
        panel.style.removeProperty("top");
        panel.style.removeProperty("right");
        panel.style.removeProperty("bottom");
      }
      debug.enable();
    } else {
      panel.style.display = "none";
    }
  });

  clearBtn?.addEventListener("click", () => {
    debug.clearLogs();
  });

  closeBtn?.addEventListener("click", () => {
    if (panel) panel.style.display = "none";
  });

  tabs.forEach((tab) => {
    tab.addEventListener("click", (e) => {
      const panelId = (e.currentTarget as HTMLElement).getAttribute(
        "data-panel"
      );
      if (panelId) {
        showPanel(panelId);
      }
    });
  });

  // Handle keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    // Alt + D to toggle panel
    if (e.altKey && e.key === "d") {
      toggleBtn?.click();
    }
    // Esc to close panel
    if (e.key === "Escape" && isVisible) {
      closeBtn?.click();
    }
  });

  const copyBtn = document.getElementById("copy-logs");
  copyBtn?.addEventListener("click", () => {
    const activeFilters = Array.from(
      document.querySelectorAll("[data-filter-id]:checked")
    )
      .map((el) => (el as HTMLInputElement).dataset.filterId)
      .filter((id): id is string => id !== undefined);

    const logsText = debug.getFilteredLogsText(activeFilters);
    navigator.clipboard.writeText(logsText).then(() => {
      // Show toast or feedback
      copyBtn.classList.add("btn-success");
      setTimeout(() => copyBtn.classList.remove("btn-success"), 1000);
    });
  });

  // Copy user data button
  const copyUserDataBtn = document.getElementById("copy-user-data");
  copyUserDataBtn?.addEventListener("click", async () => {
    try {
      const { default: UserService } = await import("../../lib/UserService");
      const userService = UserService.getInstance();
      const userData = await userService.getUser();

      if (!userData) {
        alert("No user data found. Please log in first.");
        return;
      }

      // Convert to JSON with pretty formatting
      const jsonData = JSON.stringify(userData, null, 2);

      // Copy to clipboard
      await navigator.clipboard.writeText(jsonData);

      // Show feedback
      copyUserDataBtn.classList.add("btn-success");
      copyUserDataBtn.setAttribute("title", "Copied!");
      setTimeout(() => {
        copyUserDataBtn.classList.remove("btn-success");
        copyUserDataBtn.setAttribute("title", "Copy user data as JSON");
      }, 2000);

      console.log("User data copied to clipboard");
    } catch (error) {
      console.error("Failed to copy user data:", error);
      alert("Failed to copy user data. Check console for details.");
    }
  });
}
