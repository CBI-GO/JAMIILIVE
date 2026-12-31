/**
 * Seat maps for every kind of vehicle. Rows of cells: { s: "12" } a seat, { s: "1A", vip: true } a VIP seat, "D" the driver, "door", null = aisle.
 * The server uses them to know which seats exist; the app draws them.
 */
export type Seat = { s: string; vip?: boolean };
export type Cell = Seat | "D" | "door" | null;
const seat = (s: string | number, extra?: { vip: boolean }): Cell => ({ s: String(s), ...extra });

function grid({ left, right, rows, back = 0, front = [] }: { left: number; right: number; rows: number; back?: number; front?: Cell[][] }): Cell[][] {
  const out = [...front]; let n = 1;
  for (let r = 0; r < rows; r++) {
    const row: Cell[] = [];
    for (let i = 0; i < left; i++) row.push(seat(n++));
    row.push(null);
    for (let i = 0; i < right; i++) row.push(seat(n++));
    out.push(row);
  }
  if (back) { const row: Cell[] = []; for (let i = 0; i < back; i++) row.push(seat(n++)); out.push(row); }
  return out;
}

export const LAYOUTS: Record<string, { name: string; kind: string; rows: Cell[][]; capacity?: number }> = {
  // Toyota Hiace matatu: driver + 2 in front, then 4 rows of 3 (door on the left of row 1)
  hiace14: { name: '14-seater matatu (Toyota Hiace)', kind: 'matatu', rows: [['D', seat(1), seat(2)], ['door', seat(3), seat(4), seat(5)], [seat(6), seat(7), seat(8)], [seat(9), seat(10), seat(11)], [seat(12), seat(13), seat(14)]] },
  shuttle11: { name: '11-seater executive shuttle', kind: 'shuttle', rows: [['D', null, seat(1)], ['door', seat(2), null, seat(3)], [seat(4), null, seat(5), seat(6)], [seat(7), null, seat(8), seat(9)], [seat(10), seat(11)]] },
  noah7: { name: '7-seater (Toyota Noah)', kind: 'shuttle', rows: [['D', seat(1)], [seat(2), seat(3), seat(4)], [seat(5), seat(6), seat(7)]] },
  coaster33: { name: '33-seater mini-bus (Isuzu NQR / Coaster)', kind: 'bus', rows: grid({ left: 2, right: 2, rows: 7, back: 5, front: [['D', null, null, 'door']] }) },
  bus49: { name: '49-seater coach (2+2)', kind: 'bus', rows: grid({ left: 2, right: 2, rows: 11, back: 5, front: [['D', null, null, 'door']] }) },
  vip36: { name: '36-seater VIP coach (2+1, reclining)', kind: 'bus', rows: grid({ left: 2, right: 1, rows: 12, front: [['D', null, 'door']] }).map((r) => r.map((c) => (c && typeof c === "object" ? { ...c, vip: true } : c))) },
  train_coach: { name: 'Train coach (2+2)', kind: 'train', rows: Array.from({ length: 16 }, (_, r) => [seat(`${r + 1}A`), seat(`${r + 1}B`), null, seat(`${r + 1}C`), seat(`${r + 1}D`)]) },
  ferry: { name: 'Passenger ferry (open seating)', kind: 'ferry', rows: [], capacity: 300 },
  // v17 aircraft: Dash 8 Q400 style, 2+2, rows 1-2 business (VIP), 76 seats; Embraer-style jet 2+2, 96 seats
  dash8: { name: 'Turboprop (Dash 8 Q400, 2+2)', kind: 'flight', rows: Array.from({ length: 19 }, (_, r) => [seat(`${r + 1}A`, r < 2 ? { vip: true } : undefined), seat(`${r + 1}B`, r < 2 ? { vip: true } : undefined), null, seat(`${r + 1}C`, r < 2 ? { vip: true } : undefined), seat(`${r + 1}D`, r < 2 ? { vip: true } : undefined)]) },
  jet96: { name: 'Regional jet (Embraer 190, 2+2)', kind: 'flight', rows: Array.from({ length: 24 }, (_, r) => [seat(`${r + 1}A`, r < 3 ? { vip: true } : undefined), seat(`${r + 1}B`, r < 3 ? { vip: true } : undefined), null, seat(`${r + 1}C`, r < 3 ? { vip: true } : undefined), seat(`${r + 1}D`, r < 3 ? { vip: true } : undefined)]) },
};

export const seatCells = (key: string) => (LAYOUTS[key]?.rows ?? []).flat().filter((c): c is Seat => !!c && typeof c === "object");
export const capacityOf = (key: string) => LAYOUTS[key]?.capacity ?? seatCells(key).length;