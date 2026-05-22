/**
 * tsp_ui.js
 * UI orchestrator — tabs, buttons, stats, wiring between providers, solver & canvas.
 * All code in English.
 */

class TSPApp {
  /**
   * @param {object} options
   * @param {string} options.canvasId       - id of <canvas>
   * @param {object} options.providers      - { [key]: DistanceProvider } (e.g. { haversine: ..., osrm: ... })
   * @param {object} options.cities          - city definitions
   * @param {string} options.tabsContainerId - id of tabs <div>
   * @param {string} options.statsContainerId
   * @param {string} options.routeContainerId
   * @param {string} options.progressId     - id of progress <span>
   */
  constructor(options) {
    this.cities = options.cities;
    this.canvasEl = document.getElementById(options.canvasId);
    this.renderer = new CanvasRenderer(this.canvasEl, this.cities);

    this.providers = options.providers; // { haversine: HaversineProvider, osrm: OSRMProvider }
    this.activeProviderKey = null;

    // UI element references
    this.tabsContainer = document.getElementById(options.tabsContainerId);
    this.statsContainer = document.getElementById(options.statsContainerId);
    this.routeContainer = document.getElementById(options.routeContainerId);
    this.progressEl = document.getElementById(options.progressId);

    // Buttons
    this.btnGreedy = document.getElementById("btnGreedy");
    this.btnGA = document.getElementById("btnGA");
    this.btnReset = document.getElementById("btnReset");

    // Per-provider state
    // { [key]: { matrix: number[][], solver: TSPSolver, greedyRoute: number[], gaRoute: number[], gaRunning: boolean } }
    this.state = {};

    this.initTabs();
    this.renderer.draw();
  }

  // ─── TAB MANAGEMENT ───────────────────────────
  initTabs() {
    const keys = Object.keys(this.providers);
    this.tabsContainer.innerHTML = "";

    keys.forEach((key) => {
      const provider = this.providers[key];
      const btn = document.createElement("button");
      btn.className = "tab-btn";
      btn.dataset.provider = key;
      btn.textContent = provider.label;
      if (provider instanceof OSRMProvider) {
        btn.textContent += " \u23f3"; // hourglass while loading
      }
      btn.addEventListener("click", () => this.switchTab(key));
      this.tabsContainer.appendChild(btn);
    });

    // Default: first provider
    this.switchTab(keys[0]);
  }

  async switchTab(key) {
    // Update active tab styling
    this.tabsContainer.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.provider === key);
    });

    this.activeProviderKey = key;
    this.progressEl.textContent = "";

    // Ensure this provider's matrix is loaded
    if (!this.state[key]) {
      await this._loadProvider(key);
    }

    this._renderCurrentState();
    this._updateStats();
    this._updateButtonState();
  }

  async _loadProvider(key) {
    const provider = this.providers[key];
    const tabBtn = this.tabsContainer.querySelector(`[data-provider="${key}"]`);

    try {
      tabBtn.textContent = provider.label + " \u23f3 Loading...";
      const matrix = await provider.getMatrix(this.cities);
      this.state[key] = {
        matrix,
        solver: new TSPSolver(matrix),
        greedyRoute: null,
        gaRoute: null,
        gaRunning: false,
      };
      tabBtn.textContent = provider.label + " \u2705";
    } catch (err) {
      console.error(`Failed to load ${key}:`, err);
      tabBtn.textContent = provider.label + " \u274c";
      this.state[key] = {
        matrix: null,
        solver: null,
        greedyRoute: null,
        gaRoute: null,
        gaRunning: false,
        error: err.message,
      };
      if (key === this.activeProviderKey) {
        this.progressEl.textContent = `Error: ${err.message}`;
      }
    }
  }

  _updateButtonState() {
    const s = this.state[this.activeProviderKey];
    const running = !!(s && s.gaRunning);
    this.btnGreedy.disabled = running;
    this.btnGA.disabled = running;
    this.btnReset.disabled = running;
  }

  // ─── ACTIONS ───────────────────────────────────
  runGreedy() {
    const s = this.state[this.activeProviderKey];
    if (!s || !s.solver || s.gaRunning) return;
    s.greedyRoute = s.solver.greedy();
    this._renderCurrentState();
    this._updateStats();
  }

  async startGA() {
    const s = this.state[this.activeProviderKey];
    if (!s || !s.solver || s.gaRunning) return;

    // Need greedy route as seed
    if (!s.greedyRoute) {
      s.greedyRoute = s.solver.greedy();
    }

    s.gaRunning = true;
    this._updateButtonState();
    this.progressEl.textContent = "Initialising...";

    const options = {
      populationSize: 100,
      generations: 500,
      chunkSize: 25,
      mutationRate: 0.08,
      onProgress: (info) => {
        s.gaRoute = info.bestRoute;
        this._renderCurrentState();
        this._updateStats();
        if (info.done) {
          this.progressEl.textContent = `Completed (${info.totalGenerations} generations)`;
          s.gaRunning = false;
          this._updateButtonState();
        } else {
          this.progressEl.textContent = `Gen ${info.generation}/${info.totalGenerations} \u2014 ${info.bestDistance.toFixed(1)} km`;
        }
      },
    };

    const result = await s.solver.genetic(s.greedyRoute, options);
    s.gaRoute = result.route;
    s.gaRunning = false;
    this._renderCurrentState();
    this._updateStats();
    this._updateButtonState();
  }

  reset() {
    const s = this.state[this.activeProviderKey];
    if (!s || s.gaRunning) return;
    s.greedyRoute = null;
    s.gaRoute = null;
    s.gaRunning = false;
    this.progressEl.textContent = "";
    this._renderCurrentState();
    this._updateStats();
    this._updateButtonState();
  }

  // ─── RENDER ────────────────────────────────────
  _renderCurrentState() {
    const s = this.state[this.activeProviderKey];
    const routes = {};

    if (s && s.greedyRoute) {
      routes.greedy = { route: s.greedyRoute, color: "#378ADD" };
    }
    if (s && s.gaRoute) {
      routes.genetic = { route: s.gaRoute, color: "#1D9E75" };
    }

    this.renderer.draw(routes);
  }

  _updateStats() {
    const s = this.state[this.activeProviderKey];
    const hasGreedy = !!(s && s.greedyRoute && s.solver);
    const hasGA = !!(s && s.gaRoute && s.solver);

    this.statsContainer.style.display = hasGreedy || hasGA ? "grid" : "none";
    this.routeContainer.style.display = hasGreedy || hasGA ? "grid" : "none";

    if (hasGreedy) {
      const dist = s.solver.totalDistance(s.greedyRoute);
      document.getElementById("dG").textContent = dist.toFixed(1) + " km";
      document.getElementById("stepsG").innerHTML = [...s.greedyRoute]
        .map((i, idx) => `${idx + 1}. ${this.cities[i].name}`)
        .join("<br>");
    }

    if (hasGA) {
      const dist = s.solver.totalDistance(s.gaRoute);
      document.getElementById("dGA").textContent = dist.toFixed(1) + " km";
      document.getElementById("stepsGA").innerHTML = [...s.gaRoute]
        .map((i, idx) => `${idx + 1}. ${this.cities[i].name}`)
        .join("<br>");
    } else {
      document.getElementById("dGA").textContent = "—";
      document.getElementById("stepsGA").innerHTML = "";
    }

    if (hasGreedy && hasGA) {
      const dg = s.solver.totalDistance(s.greedyRoute);
      const dga = s.solver.totalDistance(s.gaRoute);
      const improvement = ((dg - dga) / dg) * 100;
      const el = document.getElementById("dImp");
      const sign = improvement >= 0 ? "-" : "+";
      el.textContent = sign + Math.abs(improvement).toFixed(1) + "%";
      el.style.color = improvement > 0 ? "#1D9E75" : "#D85A30";
    } else {
      document.getElementById("dImp").textContent = "—";
    }
  }
}
