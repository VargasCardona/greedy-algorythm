/**
 * tsp_canvas.js
 * Canvas renderer for drawing cities and TSP routes on an HTML canvas.
 * All code in English.
 */

class CanvasRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{name:string, lng:number, lat:number}[]} cities
   * @param {object} [options]
   * @param {number} [options.padding=46]     - px padding inside canvas
   * @param {string} [options.startColor='#D85A30'] - fill colour for the start city
   * @param {string} [options.cityColorDark='#888780']
   * @param {string} [options.cityColorLight='#5F5E5A']
   * @param {string} [options.textColorDark='#B4B2A9']
   * @param {string} [options.textColorLight='#2C2C2A']
   */
  constructor(canvas, cities, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cities = cities;
    this.CW = canvas.width;
    this.CH = canvas.height;

    this.padding = options.padding ?? 46;
    this.startColor = options.startColor ?? "#D85A30";
    this.cityColorDark = options.cityColorDark ?? "#888780";
    this.cityColorLight = options.cityColorLight ?? "#5F5E5A";
    this.textColorDark = options.textColorDark ?? "#B4B2A9";
    this.textColorLight = options.textColorLight ?? "#2C2C2A";

    // Viewport bounds (with small margin)
    const lngs = cities.map((c) => c.lng);
    const lats = cities.map((c) => c.lat);
    this.minLng = Math.min(...lngs) - 0.008;
    this.maxLng = Math.max(...lngs) + 0.008;
    this.minLat = Math.min(...lats) - 0.008;
    this.maxLat = Math.max(...lats) + 0.008;

    // Pre-computed pixel positions
    this.pixels = cities.map((c) => this._toPixel(c));

    this.isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  _toPixel(c) {
    return {
      x:
        this.padding +
        ((c.lng - this.minLng) / (this.maxLng - this.minLng)) *
          (this.CW - 2 * this.padding),
      y:
        this.padding +
        ((this.maxLat - c.lat) / (this.maxLat - this.minLat)) *
          (this.CH - 2 * this.padding),
    };
  }

  /**
   * Draw the map with optional routes.
   * @param {object} [routes]
   * @param {{route:number[], color:string, alpha?:number}} [routes.greedy]
   * @param {{route:number[], color:string, alpha?:number}} [routes.genetic]
   * @param {number} [startCity=0] - index of the city to highlight as start/end
   */
  draw(routes = {}, startCity = 0) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.CW, this.CH);

    // ── Routes ──
    if (routes.greedy) {
      this._drawRoute(
        routes.greedy.route,
        routes.greedy.color,
        routes.greedy.alpha ?? (routes.genetic ? 0.45 : 1),
      );
    }
    if (routes.genetic) {
      this._drawRoute(
        routes.genetic.route,
        routes.genetic.color,
        routes.genetic.alpha ?? 1,
      );
    }

    // ── City dots & labels ──
    this.cities.forEach((city, i) => {
      const p = this.pixels[i];
      const isStart = i === startCity;

      ctx.beginPath();
      ctx.arc(p.x, p.y, isStart ? 8 : 5, 0, 2 * Math.PI);
      ctx.fillStyle = isStart
        ? this.startColor
        : this.isDark
          ? this.cityColorDark
          : this.cityColorLight;
      ctx.fill();

      ctx.strokeStyle = this.isDark ? "#1a1a1a" : "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Label
      const textColor = this.isDark ? this.textColorDark : this.textColorLight;
      ctx.fillStyle = textColor;
      ctx.font = (isStart ? "500 " : "") + "11px sans-serif";
      const tw = ctx.measureText(city.name).width;

      let lx = p.x + 10;
      let ly = p.y + 4;
      if (p.x + 10 + tw > this.CW - 4) lx = p.x - 10 - tw;
      if (p.y < 18) ly = p.y + 18;
      if (p.y > this.CH - 12) ly = p.y - 8;

      ctx.fillText(city.name, lx, ly);
    });
  }

  /** Draw a single closed polyline on the canvas. */
  _drawRoute(route, color, alpha = 1) {
    if (!route || route.length < 2) return;
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.moveTo(this.pixels[route[0]].x, this.pixels[route[0]].y);
    for (let i = 1; i < route.length; i++) {
      ctx.lineTo(this.pixels[route[i]].x, this.pixels[route[i]].y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Re-check dark/light mode (call on theme change if needed). */
  refreshTheme() {
    this.isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
}
