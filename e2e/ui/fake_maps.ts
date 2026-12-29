// A stand-in for the Google Maps SDK: enough of it for the map view to draw its pins and name a place, with no network.
export const FAKE_SDK = `(() => {
  class Map {
    constructor(el, o) { this.c = o.center; this.z = o.zoom; this.l = {}; el.style.background = '#cde' }
    getCenter() { return { lat: () => this.c.lat, lng: () => this.c.lng } }
    getZoom() { return this.z }
    moveCamera(c) { this.c = c.center; this.z = c.zoom; setTimeout(() => this.l.idle && this.l.idle(), 0) }
    addListener(e, f) { this.l[e] = f }
  }
  class Geocoder {
    async geocode() {
      if (localStorage.getItem('fake.geocode') === 'fail') throw new Error('no')
      return { results: [{ formatted_address: '1 Very Long Street Name Indeed, 75004 Faketown, Far Away Country', address_components: [{ long_name: 'Paris 04 Hotel-de-Ville and the Old Quarter Around It', types: ['point_of_interest'] }] }] }
    }
  }
  window.google = { maps: { importLibrary: async (name) => (name === 'geocoding' ? { Geocoder } : { Map }) } }
  window[new URL(document.currentScript.src).searchParams.get('callback')]()
})()`
