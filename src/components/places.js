/**
 * v17 Places people pick for rides, parcels and errands (approximate centre points).
 * Murang'a County first (the pilot), then Nairobi and the big towns. "Use my location" uses the phone's GPS.
 */
export const PLACES = [
  // Murang'a County
  ["Murang'a town stage", -0.7210, 37.1526], ["Murang'a Level 5 Hospital", -0.7167, 37.1497], ["Mukuyu", -0.7310, 37.1660],
  ["Kenol", -0.8790, 37.1300], ["Kabati", -0.9120, 37.1270], ["Maragua", -0.7960, 37.1330], ["Makuyu", -0.8980, 37.1890],
  ["Saba Saba", -0.8590, 37.1640], ["Kandara", -0.9010, 37.0040], ["Kangema", -0.6880, 36.9660], ["Kiriaini", -0.6150, 36.9330],
  ["Kahuro", -0.7020, 37.0670], ["Kigumo", -0.7840, 37.0190], ["Gatura", -0.9640, 36.9910], ["Sagana", -0.6640, 37.2060],
  ["Murang'a University", -0.7330, 37.1490], ["Ihura stadium", -0.7180, 37.1560], ["Kiharu", -0.7380, 37.1080],
  // Central & Nairobi metro
  ["Thika town", -1.0333, 37.0693], ["Juja", -1.1020, 37.0140], ["Ruiru", -1.1460, 36.9600], ["Nyeri town", -0.4201, 36.9476],
  ["Karatina", -0.4830, 37.1270], ["Nairobi CBD (Kencom)", -1.2864, 36.8250], ["Westlands", -1.2676, 36.8108], ["Kilimani", -1.2900, 36.7840],
  ["JKIA airport", -1.3192, 36.9278], ["Wilson Airport", -1.3217, 36.8148], ["SGR Nairobi Terminus", -1.3664, 36.8994],
  ["Rongai", -1.3960, 36.7560], ["Kitengela", -1.4730, 36.9600], ["Embakasi", -1.3150, 36.8930], ["Kasarani", -1.2210, 36.8980],
  ["Karen", -1.3190, 36.7080], ["Eastleigh", -1.2740, 36.8510], ["Githurai 45", -1.2050, 36.9160], ["Kikuyu", -1.2460, 36.6630],
  // Big towns
  ["Mombasa CBD", -4.0435, 39.6682], ["Nakuru town", -0.3031, 36.0800], ["Kisumu CBD", -0.0917, 34.7680], ["Eldoret town", 0.5143, 35.2698],
  ["Meru town", 0.0470, 37.6490], ["Embu town", -0.5390, 37.4570], ["Machakos town", -1.5177, 37.2634], ["Nanyuki", 0.0167, 37.0722],
].map(([label, lat, lng]) => ({ label, lat, lng }));

export const searchPlaces = (q) => {
  const t = q.trim().toLowerCase();
  if (!t) return PLACES.slice(0, 8);
  return PLACES.filter((p) => p.label.toLowerCase().includes(t)).slice(0, 8);
};

/** The phone's location, or null (refused / not available). */
export function myLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition((p) => resolve({ label: 'My location', lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) }),
      () => resolve(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 });
  });
}
