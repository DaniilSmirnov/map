import L from 'leaflet';

type Item = L.Marker | L.Polyline;

/**
 * Keeps on the map only the layers close to the view. Every point and line has a copy on five worlds side by side,
 * and drawing all of them at once makes zooming stutter.
 */
export class NearView {
  private items = new Map<Item, L.LatLngBounds>();
  private checked = 0;

  constructor(private map: L.Map, private host: L.Map | L.LayerGroup = map, private returned = () => {}) {
    map.on('moveend resize', () => this.update(true));
    // A long drag or flight reaches new places before it ends. Nothing is added during a zoom animation:
    // it would be placed on the old scale.
    map.on('move', () => {
      if ((map as unknown as { _animatingZoom?: boolean })._animatingZoom || performance.now() - this.checked < 120) return;
      this.update(false);
    });
  }

  add(item: Item) {
    const bounds = item instanceof L.Marker ? L.latLngBounds([item.getLatLng()]) : item.getBounds();
    this.items.set(item, bounds);
    if (this.area().intersects(bounds)) this.host.addLayer(item);
  }

  remove(item: Item) {
    this.items.delete(item);
    this.host.removeLayer(item);
  }

  has(item: Item) { return this.items.has(item); }

  all() { return [...this.items.keys()]; }

  clear() {
    for (const item of this.items.keys()) this.host.removeLayer(item);
    this.items.clear();
  }

  /** The view with a margin; the margin also covers zooming out by one step, which is impossible at the smallest scale. */
  private area() {
    return this.map.getBounds().pad(this.map.getZoom() <= this.map.getMinZoom() ? 0.15 : 0.6);
  }

  private update(drop: boolean) {
    this.checked = performance.now();
    const area = this.area();
    let added = false;
    for (const [item, bounds] of this.items) {
      const shown = this.host.hasLayer(item);
      if (area.intersects(bounds)) { if (!shown) { this.host.addLayer(item); added = true; } }
      else if (shown && drop && !this.inUse(item)) this.host.removeLayer(item);
    }
    if (added) this.returned();
  }

  /** Removing a layer would close its popup or lose the keyboard focus. */
  private inUse(item: Item) {
    const element = item.getElement();
    return item.isPopupOpen() || (!!element && element === document.activeElement);
  }
}
