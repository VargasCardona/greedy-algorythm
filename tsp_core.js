/**
 * tsp_core.js
 * Core TSP logic: distance providers (Haversine & OSRM), TSPSolver, and utilities.
 * All code in English.
 */

// ──────────────────────────────────────────────
// 1. Haversine distance formula (km)
// ──────────────────────────────────────────────
function haversineKm(a, b) {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const x =
    sinDLat * sinDLat +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * sinDLng * sinDLng;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

// ──────────────────────────────────────────────
// 2. Distance Providers (base + two implementations)
// ──────────────────────────────────────────────
class DistanceProvider {
  /**
   * Returns a Promise that resolves to an N×N distance matrix (km).
   * @param {{name:string, lng:number, lat:number}[]} cities
   * @returns {Promise<number[][]>}
   */
  async getMatrix(cities) {
    throw new Error("Not implemented");
  }

  /** Human-readable label for the tab / legend. */
  get label() {
    throw new Error("Not implemented");
  }

  /** Short key for internal use. */
  get key() {
    throw new Error("Not implemented");
  }
}

class HaversineProvider extends DistanceProvider {
  get label() {
    return "Haversine (straight-line)";
  }
  get key() {
    return "haversine";
  }

  async getMatrix(cities) {
    const N = cities.length;
    const D = Array.from({ length: N }, () => new Array(N));
    for (let i = 0; i < N; i++) {
      D[i][i] = 0;
      for (let j = i + 1; j < N; j++) {
        const d = haversineKm(cities[i], cities[j]);
        D[i][j] = d;
        D[j][i] = d;
      }
    }
    return D;
  }
}

class OSRMProvider extends DistanceProvider {
  constructor(baseUrl = "https://router.project-osrm.org") {
    super();
    this.baseUrl = baseUrl;
  }

  get label() {
    return "OSRM (real roads)";
  }
  get key() {
    return "osrm";
  }

  async getMatrix(cities) {
    const coordString = cities.map((c) => `${c.lng},${c.lat}`).join(";");
    const url = `${this.baseUrl}/table/v1/driving/${coordString}?annotations=distance`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`OSRM HTTP ${response.status}`);
    }
    const data = await response.json();
    if (data.code !== "Ok") {
      throw new Error(`OSRM error: ${data.code}`);
    }

    const N = cities.length;
    const D = Array.from({ length: N }, () => new Array(N));
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const raw = data.distances[i][j];
        if (raw == null) {
          throw new Error(
            `OSRM returned null distance for ${cities[i].name} → ${cities[j].name}`,
          );
        }
        // OSRM returns meters → convert to km with 2 decimal places
        D[i][j] = Math.round(raw / 10) / 100;
      }
    }
    return D;
  }
}

// ──────────────────────────────────────────────
// 3. TSP Solver  (greedy + genetic)
// ──────────────────────────────────────────────
class TSPSolver {
  /**
   * @param {number[][]} matrix   - N×N distance matrix (km)
   * @param {number}     startCity - index of the starting / ending city (default 0)
   */
  constructor(matrix, startCity = 0) {
    this.matrix = matrix;
    this.N = matrix.length;
    this.startCity = startCity;
  }

  /** Total distance of a closed route [start, …, start]. */
  totalDistance(route) {
    let d = 0;
    for (let i = 0; i < route.length - 1; i++) {
      d += this.matrix[route[i]][route[i + 1]];
    }
    return d;
  }

  /** Greedy nearest-neighbour heuristic.  Returns closed route. */
  greedy() {
    const visited = new Array(this.N).fill(false);
    const route = [this.startCity];
    visited[this.startCity] = true;

    for (let step = 1; step < this.N; step++) {
      const last = route[route.length - 1];
      let best = -1;
      let bestDist = Infinity;
      for (let j = 0; j < this.N; j++) {
        if (!visited[j] && this.matrix[last][j] < bestDist) {
          bestDist = this.matrix[last][j];
          best = j;
        }
      }
      route.push(best);
      visited[best] = true;
    }

    route.push(this.startCity); // return to start
    return route;
  }

  /**
   * Genetic algorithm optimisation.
   *
   * @param {number[]} seedRoute  - closed route used to seed the initial population
   * @param {object}   [options]  - { populationSize, generations, chunkSize, mutationRate, onProgress }
   * @returns {Promise<{route: number[], distance: number}>}
   */
  async genetic(seedRoute, options = {}) {
    const {
      populationSize = 100,
      generations = 500,
      chunkSize = 25,
      mutationRate = 0.08,
      onProgress = null,
    } = options;

    // Work with the inner cities only (exclude start & final return)
    const innerCities = seedRoute.slice(1, -1);
    const n = innerCities.length;

    // ---- helpers ----
    const evaluate = (ind) =>
      this.totalDistance([this.startCity, ...ind, this.startCity]);

    const fitnessCache = new WeakMap();
    const getFitness = (ind) => {
      if (fitnessCache.has(ind)) return fitnessCache.get(ind);
      const d = evaluate(ind);
      fitnessCache.set(ind, d);
      return d;
    };

    const randomIndividual = () => {
      const arr = [...innerCities];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    const crossover = (p1, p2) => {
      let s = Math.floor(Math.random() * n);
      let e = Math.floor(Math.random() * n);
      if (s > e) [s, e] = [e, s];

      const child = new Array(n).fill(-1);
      for (let i = s; i <= e; i++) child[i] = p1[i];
      const used = new Set(child.filter((x) => x !== -1));

      let ptr = 0;
      for (let i = 0; i < n; i++) {
        if (!used.has(p2[i])) {
          while (child[ptr] !== -1) ptr++;
          child[ptr] = p2[i];
        }
      }
      return child;
    };

    const mutate = (ind) => {
      const arr = [...ind];
      if (Math.random() < mutationRate) {
        const i = Math.floor(Math.random() * n);
        const j = Math.floor(Math.random() * n);
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      if (Math.random() < mutationRate * 0.5) {
        const i = Math.floor(Math.random() * n);
        const j = Math.floor(Math.random() * n);
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    const tournament = (pop, k = 4) => {
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i < k; i++) {
        const ind = pop[Math.floor(Math.random() * pop.length)];
        const d = getFitness(ind);
        if (d < bestD) {
          bestD = d;
          best = ind;
        }
      }
      return best;
    };

    // ---- initialise population ----
    let population = [
      innerCities,
      ...Array.from({ length: populationSize - 1 }, randomIndividual),
    ];

    let bestEver = [...innerCities];
    let bestEverDist = evaluate(innerCities);

    for (let gen = 0; gen < generations; gen += chunkSize) {
      const endGen = Math.min(gen + chunkSize, generations);

      for (let g = gen; g < endGen; g++) {
        population.sort((a, b) => getFitness(a) - getFitness(b));

        const currentBest = population[0];
        const currentDist = getFitness(currentBest);
        if (currentDist < bestEverDist) {
          bestEverDist = currentDist;
          bestEver = [...currentBest];
        }

        // Elitism – keep top 2
        const nextGen = [population[0], population[1]];

        while (nextGen.length < populationSize) {
          const p1 = tournament(population);
          const p2 = tournament(population);
          let child = crossover(p1, p2);
          child = mutate(child);
          nextGen.push(child);
        }

        population = nextGen;
      }

      // Report progress after each chunk
      population.sort((a, b) => getFitness(a) - getFitness(b));
      if (onProgress) {
        onProgress({
          generation: endGen,
          totalGenerations: generations,
          bestRoute: [this.startCity, ...population[0], this.startCity],
          bestDistance: getFitness(population[0]),
          done: endGen >= generations,
        });
      }

      // Yield to the browser to keep the UI responsive
      await new Promise((r) => setTimeout(r, 0));
    }

    const finalRoute = [this.startCity, ...bestEver, this.startCity];
    return { route: finalRoute, distance: bestEverDist };
  }
}
